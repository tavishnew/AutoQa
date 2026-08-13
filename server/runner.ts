import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import dns from "node:dns/promises";

import { TestCaseType, TestResultStatus, TestRunStatus } from "@prisma/client";
import { chromium } from "playwright";

import { analyzeFailure, testCreationSchema } from "./ai.js";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { emitRunEvent } from "./events.js";
import { AppError, redact } from "./security.js";

const activeRuns = new Map<string, AbortController>();

function isPrivateAddress(address: string): boolean {
  if (address === "::1" || address === "0.0.0.0" || address.startsWith("fe80:") || address.startsWith("fc") || address.startsWith("fd")) return true;
  if (net.isIPv4(address)) {
    const [a, b] = address.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  return false;
}

async function validateExternalUrl(value: string): Promise<URL> {
  let target: URL;
  try { target = new URL(value); } catch { throw new AppError(400, "INVALID_TARGET_URL", "A valid HTTP or HTTPS target URL is required."); }
  if (!["http:", "https:"].includes(target.protocol)) throw new AppError(400, "INVALID_TARGET_URL", "Only HTTP and HTTPS targets are allowed.");
  if (target.username || target.password) throw new AppError(400, "INVALID_TARGET_URL", "Target URLs may not contain credentials.");
  const addresses = net.isIP(target.hostname) ? [{ address: target.hostname }] : await dns.lookup(target.hostname, { all: true });
  if (config.NODE_ENV === "production" && addresses.some((entry) => isPrivateAddress(entry.address))) {
    throw new AppError(400, "PRIVATE_TARGET_BLOCKED", "Private or loopback target addresses are blocked in production.");
  }
  return target;
}

async function targetForProject(baseUrl: string, requestedUrl: string): Promise<string> {
  const base = await validateExternalUrl(baseUrl);
  const candidate = new URL(requestedUrl, base);
  if (candidate.origin !== base.origin) throw new AppError(400, "CROSS_ORIGIN_TARGET_BLOCKED", "Test steps may only target the project’s configured origin.");
  await validateExternalUrl(candidate.toString());
  return candidate.toString();
}

function artifactPath(runId: string, testId: string, filename: string): string {
  const safeRun = runId.replace(/[^a-zA-Z0-9_-]/g, "");
  const safeTest = testId.replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(config.artifactsDir, safeRun, safeTest, filename);
}

function getAtPath(value: unknown, pathExpression: string): unknown {
  return pathExpression.split(".").filter(Boolean).reduce<unknown>((current, segment) => {
    if (current && typeof current === "object" && segment in (current as Record<string, unknown>)) return (current as Record<string, unknown>)[segment];
    return undefined;
  }, value);
}

async function executeApiTest(runId: string, testCase: { id: string; steps: unknown }, baseUrl: string, signal: AbortSignal) {
  const test = testCreationSchema.parse({ name: "validated", type: TestCaseType.API, steps: testCase.steps });
  const step = test.steps as { method: string; url: string; headers: Record<string, string>; query: Record<string, string>; body?: unknown; expectedStatus: number; assertions: Array<{ path: string; equals: unknown }> };
  const target = new URL(await targetForProject(baseUrl, step.url));
  for (const [key, value] of Object.entries(step.query)) target.searchParams.set(key, value);
  const startedAt = performance.now();
  let response: Response;
  try {
    response = await fetch(target, {
      method: step.method,
      headers: { ...step.headers, ...(step.body !== undefined && !Object.keys(step.headers).some((key) => key.toLowerCase() === "content-type") ? { "content-type": "application/json" } : {}) },
      body: step.body === undefined ? undefined : JSON.stringify(step.body),
      redirect: "manual",
      signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
    });
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : "API request failed");
  }
  const duration = Math.round(performance.now() - startedAt);
  const text = await response.text();
  let body: unknown = text;
  try { body = JSON.parse(text); } catch { /* response is intentionally retained as text */ }
  const assertions = [
    { path: "status", expected: step.expectedStatus, actual: response.status, passed: response.status === step.expectedStatus },
    ...step.assertions.map((assertion) => {
      const actual = getAtPath(body, assertion.path);
      return { ...assertion, actual, passed: JSON.stringify(actual) === JSON.stringify(assertion.equals) };
    }),
  ];
  if (assertions.some((assertion) => !assertion.passed)) throw Object.assign(new Error("One or more API assertions failed."), { api: { duration, request: { method: step.method, url: target.toString(), headers: redact(step.headers), body: redact(step.body) }, response: { status: response.status, headers: Object.fromEntries(response.headers), body: redact(body) }, assertions } });
  return { duration, request: { method: step.method, url: target.toString(), headers: redact(step.headers), body: redact(step.body) }, response: { status: response.status, headers: Object.fromEntries(response.headers), body: redact(body) }, assertions };
}

async function executeBrowserTest(runId: string, testCase: { id: string; steps: unknown }, baseUrl: string, signal: AbortSignal) {
  const test = testCreationSchema.parse({ name: "validated", type: TestCaseType.BROWSER, steps: testCase.steps });
  const steps = test.steps as Array<{ action: string; url?: string; selector?: string; value?: string; text?: string }>;
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: false });
  const allowedOrigin = (await validateExternalUrl(baseUrl)).origin;
  await context.route("**/*", async (route) => {
    try {
      const requested = new URL(route.request().url());
      if (["http:", "https:"].includes(requested.protocol) && requested.origin === allowedOrigin) await route.continue();
      else await route.abort("blockedbyclient");
    } catch {
      await route.abort("blockedbyclient");
    }
  });
  const page = await context.newPage();
  await context.tracing.start({ screenshots: true, snapshots: true });
  const logs: Array<{ level: string; message: string }> = [];
  page.on("console", (entry) => logs.push({ level: entry.type(), message: entry.text().slice(0, 2000) }));
  page.on("pageerror", (entry) => logs.push({ level: "pageerror", message: entry.message.slice(0, 2000) }));
  const startedAt = performance.now();
  const screenshots: string[] = [];
  try {
    for (const step of steps) {
      if (signal.aborted) throw new AppError(409, "RUN_CANCELLED", "Run was cancelled.");
      if (step.action === "goto") await page.goto(await targetForProject(baseUrl, step.url ?? "/"), { waitUntil: "domcontentloaded", timeout: 30_000 });
      else if (step.action === "click") await page.locator(step.selector ?? "").click({ timeout: 15_000 });
      else if (step.action === "fill") await page.locator(step.selector ?? "").fill(step.value ?? "", { timeout: 15_000 });
      else if (step.action === "expectText") {
        const actual = await page.locator(step.selector ?? "").innerText({ timeout: 15_000 });
        if (!actual.includes(step.text ?? "")) throw new Error(`Expected ${step.selector} to contain ${step.text}.`);
      } else if (step.action === "expectUrl") {
        const expected = await targetForProject(baseUrl, step.url ?? "/");
        if (page.url() !== expected) throw new Error(`Expected URL ${expected}, received ${page.url()}.`);
      } else if (step.action === "screenshot") {
        const saved = await artifactPath(runId, testCase.id, `step-${screenshots.length + 1}.png`);
        await fs.mkdir(path.dirname(saved), { recursive: true });
        await page.screenshot({ path: saved, fullPage: true });
        screenshots.push(path.relative(process.cwd(), saved));
      }
    }
    return { duration: Math.round(performance.now() - startedAt), screenshots, logs };
  } catch (error) {
    const saved = artifactPath(runId, testCase.id, "failure.png");
    const tracePath = artifactPath(runId, testCase.id, "trace.zip");
    await fs.mkdir(path.dirname(saved), { recursive: true });
    await page.screenshot({ path: saved, fullPage: true }).catch(() => undefined);
    await context.tracing.stop({ path: tracePath }).catch(() => undefined);
    screenshots.push(path.relative(process.cwd(), saved));
    throw Object.assign(error instanceof Error ? error : new Error("Browser test failed"), { browser: { screenshots, logs, trace: path.relative(process.cwd(), tracePath) } });
  } finally {
    await context.tracing.stop().catch(() => undefined);
    await context.close();
    await browser.close();
  }
}

async function persistFailureAnalysis(workspaceId: string, resultId: string, testName: string, error: string, stackTrace: string | undefined, logs: unknown) {
  try {
    const analysis = await analyzeFailure(workspaceId, { testName, error, stackTrace, logs: redact(logs) });
    await prisma.failureAnalysis.upsert({ where: { testResultId: resultId }, create: { testResultId: resultId, ...analysis }, update: analysis });
  } catch (analysisError) {
    if (!(analysisError instanceof AppError) || !["AI_PROVIDER_NOT_CONFIGURED", "AI_DEFAULT_PROVIDER_NOT_CONFIGURED"].includes(analysisError.code)) {
      console.warn(JSON.stringify({ event: "failure_analysis_unavailable", resultId, reason: analysisError instanceof Error ? analysisError.message : "unknown" }));
    }
  }
}

export async function executeRun(runId: string): Promise<void> {
  const controller = new AbortController();
  activeRuns.set(runId, controller);
  try {
    const run = await prisma.testRun.findUnique({ where: { id: runId }, include: { project: { include: { workspace: true } }, suite: { include: { testCases: { where: { status: "ACTIVE" } } } }, testCase: true } });
    if (!run) return;
    const testCases = run.testCase ? [run.testCase] : run.suite ? run.suite.testCases : await prisma.testCase.findMany({ where: { suite: { projectId: run.projectId }, status: "ACTIVE" } });
    const startedAt = new Date();
    const claim = await prisma.testRun.updateMany({ where: { id: runId, status: TestRunStatus.QUEUED }, data: { status: TestRunStatus.RUNNING, startedAt, totalTests: testCases.length } });
    if (claim.count !== 1) return;
    emitRunEvent("run.started", runId, { totalTests: testCases.length });
    let passed = 0;
    let failed = 0;
    let skipped = 0;
    for (const testCase of testCases) {
      if (controller.signal.aborted) { skipped += 1; emitRunEvent("test.skipped", runId, { testCaseId: testCase.id }); continue; }
      emitRunEvent("test.started", runId, { testCaseId: testCase.id, name: testCase.name });
      const resultStartedAt = performance.now();
      try {
        const output = testCase.type === TestCaseType.API
          ? await executeApiTest(runId, testCase, run.project.baseUrl, controller.signal)
          : await executeBrowserTest(runId, testCase, run.project.baseUrl, controller.signal);
        await prisma.testResult.create({ data: { runId, testCaseId: testCase.id, status: TestResultStatus.PASSED, duration: output.duration, screenshots: "screenshots" in output ? output.screenshots : [], logs: "logs" in output ? output.logs : undefined, request: "request" in output ? output.request : undefined, response: "response" in output ? output.response : undefined, assertions: "assertions" in output ? output.assertions : undefined } });
        passed += 1;
        emitRunEvent("test.passed", runId, { testCaseId: testCase.id, duration: output.duration });
      } catch (error) {
        const typed = error as Error & { browser?: { screenshots?: string[]; logs?: unknown; trace?: string }; api?: { duration?: number; request?: unknown; response?: unknown; assertions?: unknown } };
        const duration = typed.api?.duration ?? Math.round(performance.now() - resultStartedAt);
        const result = await prisma.testResult.create({ data: { runId, testCaseId: testCase.id, status: controller.signal.aborted ? TestResultStatus.SKIPPED : TestResultStatus.FAILED, duration, error: typed.message.slice(0, 5000), stackTrace: typed.stack?.slice(0, 10_000), screenshots: typed.browser?.screenshots ?? [], trace: typed.browser?.trace, logs: typed.browser?.logs, request: typed.api?.request, response: typed.api?.response, assertions: typed.api?.assertions } });
        if (controller.signal.aborted) { skipped += 1; emitRunEvent("test.skipped", runId, { testCaseId: testCase.id }); } else { failed += 1; emitRunEvent("test.failed", runId, { testCaseId: testCase.id, error: typed.message }); void persistFailureAnalysis(run.project.workspaceId, result.id, testCase.name, typed.message, typed.stack, typed.browser?.logs ?? typed.api?.response); }
      }
    }
    const completedAt = new Date();
    const status = failed > 0 ? TestRunStatus.FAILED : TestRunStatus.PASSED;
    const completion = await prisma.testRun.updateMany({ where: { id: runId, status: TestRunStatus.RUNNING }, data: { status, completedAt, duration: completedAt.getTime() - startedAt.getTime(), passedTests: passed, failedTests: failed, skippedTests: skipped } });
    if (completion.count === 1) emitRunEvent("run.completed", runId, { status, passedTests: passed, failedTests: failed, skippedTests: skipped });
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 5000) : "Run worker failed.";
    await prisma.testRun.updateMany({ where: { id: runId, status: TestRunStatus.RUNNING }, data: { status: TestRunStatus.FAILED, completedAt: new Date(), errorMessage: message } }).catch(() => undefined);
    emitRunEvent("run.failed", runId, { error: message });
  } finally {
    activeRuns.delete(runId);
  }
}

export function enqueueRun(runId: string): void {
  setImmediate(() => { void executeRun(runId); });
}

export function cancelRun(runId: string): boolean {
  const active = activeRuns.get(runId);
  if (!active) return false;
  active.abort();
  return true;
}

export async function validateProjectTarget(baseUrl: string): Promise<void> {
  await validateExternalUrl(baseUrl);
}

export async function inspectProjectTarget(baseUrl: string): Promise<{ url: string; title: string | null; links: string[]; forms: Array<{ action: string | null; method: string | null; inputs: string[] }>; buttons: string[] }> {
  const target = await validateExternalUrl(baseUrl);
  let response: Response;
  try {
    response = await fetch(target, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(15_000), headers: { "user-agent": "AutoQA-Inspector/1.0" } });
  } catch {
    throw new AppError(502, "TARGET_UNREACHABLE", "The project URL could not be reached for test discovery.");
  }
  if (!response.ok) throw new AppError(502, "TARGET_UNREACHABLE", "The project URL returned an error during test discovery.");
  const html = (await response.text()).slice(0, 250_000);
  const attribute = (source: string, name: string) => new RegExp(`${name}\\s*=\\s*[\"']([^\"']+)[\"']`, "i").exec(source)?.[1] ?? null;
  const text = (source: string) => source.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.replace(/\s+/g, " ").trim() ?? null;
  const links = [...html.matchAll(/<a\b[^>]*>/gi)].map((match) => attribute(match[0], "href")).filter((value): value is string => Boolean(value)).slice(0, 100);
  const forms = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gi)].slice(0, 30).map((match) => ({ action: attribute(match[0], "action"), method: attribute(match[0], "method"), inputs: [...match[0].matchAll(/<(?:input|textarea|select)\b[^>]*>/gi)].map((input) => attribute(input[0], "name") ?? attribute(input[0], "type") ?? "input").slice(0, 30) }));
  const buttons = [...html.matchAll(/<(?:button|input)\b[^>]*>([\s\S]*?)<\/(?:button|input)>/gi)].map((match) => text(match[0])).filter(Boolean).slice(0, 100);
  return { url: target.toString(), title, links, forms, buttons };
}
