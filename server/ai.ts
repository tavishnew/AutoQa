import { AIProvider, ProviderConnectionStatus, TestCaseType } from "@prisma/client";
import { z } from "zod";

import { config } from "./config.js";
import { prisma } from "./db.js";
import { AppError, decryptSecret, encryptSecret } from "./security.js";

export const providerSchema = z.nativeEnum(AIProvider);
const modelSchema = z.string().trim().min(1).max(160).regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/@+\-]*$/, "Model identifiers contain unsupported characters.");
const baseUrlSchema = z.string().trim().url().max(2048).transform((value, context) => {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "Base URL must be an http(s) origin without credentials, query parameters, or fragments." });
      return z.NEVER;
    }
    return url.toString().replace(/\/$/, "");
  } catch {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid provider base URL." });
    return z.NEVER;
  }
});

export const providerConfigSchema = z.object({
  provider: providerSchema,
  model: modelSchema,
  apiKey: z.string().trim().min(1).max(2048).optional(),
  baseUrl: baseUrlSchema.optional(),
  enabled: z.boolean().default(true),
});

const browserStepSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("goto"), url: z.string().min(1).max(2048) }),
  z.object({ action: z.literal("click"), selector: z.string().min(1).max(500) }),
  z.object({ action: z.literal("fill"), selector: z.string().min(1).max(500), value: z.string().max(5000) }),
  z.object({ action: z.literal("expectText"), selector: z.string().min(1).max(500), text: z.string().min(1).max(1000) }),
  z.object({ action: z.literal("expectUrl"), url: z.string().min(1).max(2048) }),
  z.object({ action: z.literal("screenshot") }),
]);

const apiStepSchema = z.object({
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  url: z.string().min(1).max(2048),
  headers: z.record(z.string().max(500)).default({}),
  query: z.record(z.string().max(1000)).default({}),
  body: z.unknown().optional(),
  expectedStatus: z.number().int().min(100).max(599),
  assertions: z.array(z.object({ path: z.string().min(1).max(300), equals: z.unknown() })).max(20).default([]),
});

export const testCreationSchema = z.object({
  name: z.string().min(2).max(160),
  description: z.string().max(2000).optional(),
  type: z.nativeEnum(TestCaseType),
  steps: z.union([z.array(browserStepSchema).min(1).max(50), apiStepSchema]),
});

const generatedTestsSchema = z.object({ tests: z.array(testCreationSchema).min(1).max(20) });

export type ProviderInput = z.infer<typeof providerConfigSchema>;
export type GeneratedTest = z.infer<typeof testCreationSchema>;
type ProviderRecord = { provider: AIProvider; model: string; baseUrl: string | null; encryptedApiKey: string | null; enabled: boolean };
type ResolvedProvider = ProviderRecord & { workspaceId: string };

const providerMeta: Record<AIProvider, { label: string; baseUrl: string; apiKeyRequired: boolean }> = {
  OPENROUTER: { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", apiKeyRequired: true },
  NVIDIA: { label: "NVIDIA", baseUrl: "https://integrate.api.nvidia.com/v1", apiKeyRequired: true },
  OLLAMA: { label: "Ollama", baseUrl: "http://localhost:11434", apiKeyRequired: false },
};

function envConfiguration(provider: AIProvider): ProviderRecord | undefined {
  if (provider === AIProvider.OPENROUTER && config.OPENROUTER_API_KEY && config.OPENROUTER_MODEL) return { provider, model: config.OPENROUTER_MODEL, baseUrl: providerMeta[provider].baseUrl, encryptedApiKey: encryptSecret(config.OPENROUTER_API_KEY), enabled: true };
  if (provider === AIProvider.NVIDIA && config.NVIDIA_API_KEY && config.NVIDIA_MODEL) return { provider, model: config.NVIDIA_MODEL, baseUrl: providerMeta[provider].baseUrl, encryptedApiKey: encryptSecret(config.NVIDIA_API_KEY), enabled: true };
  if (provider === AIProvider.OLLAMA && config.OLLAMA_MODEL) return { provider, model: config.OLLAMA_MODEL, baseUrl: config.OLLAMA_BASE_URL, encryptedApiKey: null, enabled: true };
  return undefined;
}

function apiKeyPreview(lastFour: string | null): string | undefined {
  return lastFour ? `••••••••${lastFour}` : undefined;
}

function connectionStatus(configured: { enabled: boolean; encryptedApiKey: string | null; provider: AIProvider; lastConnectionStatus: ProviderConnectionStatus | null }): "NOT_CONFIGURED" | "CONNECTED" | "CONNECTION_FAILED" | "DISABLED" {
  if (!configured.enabled) return "DISABLED";
  if (configured.provider !== AIProvider.OLLAMA && !configured.encryptedApiKey) return "NOT_CONFIGURED";
  if (configured.lastConnectionStatus === ProviderConnectionStatus.FAILED) return "CONNECTION_FAILED";
  return configured.lastConnectionStatus === ProviderConnectionStatus.CONNECTED ? "CONNECTED" : "NOT_CONFIGURED";
}

function providerUrl(provider: AIProvider, input?: string): string {
  if (provider !== AIProvider.OLLAMA && input && input !== providerMeta[provider].baseUrl) throw new AppError(400, "INVALID_PROVIDER_URL", "Only Ollama supports a custom base URL.");
  const raw = input ?? providerMeta[provider].baseUrl;
  const parsed = baseUrlSchema.safeParse(raw);
  if (!parsed.success) throw new AppError(400, "INVALID_PROVIDER_URL", "The provider base URL is invalid.");
  return parsed.data;
}

function configuredRecord(config: ProviderRecord): ResolvedProvider {
  return { ...config, workspaceId: "" };
}

async function enabledRecord(workspaceId: string, provider: AIProvider): Promise<ResolvedProvider | undefined> {
  const saved = await prisma.aIProviderConfig.findUnique({ where: { workspaceId_provider: { workspaceId, provider } }, select: { provider: true, model: true, baseUrl: true, encryptedApiKey: true, enabled: true } });
  if (saved?.enabled && (provider === AIProvider.OLLAMA || saved.encryptedApiKey)) return { ...saved, workspaceId };
  const fallback = envConfiguration(provider);
  return fallback ? { ...configuredRecord(fallback), workspaceId } : undefined;
}

export async function configuredProvider(workspaceId: string, preferred?: AIProvider): Promise<ResolvedProvider> {
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { defaultAIProvider: true, fallbackAIProvider: true, fallbackEnabled: true } });
  if (!workspace) throw new AppError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
  const ordered = preferred ? [preferred] : [workspace.defaultAIProvider, ...(workspace.fallbackEnabled ? [workspace.fallbackAIProvider] : [])].filter((provider): provider is AIProvider => Boolean(provider));
  for (const provider of [...new Set(ordered)]) {
    const selected = await enabledRecord(workspaceId, provider);
    if (selected) return selected;
  }
  if (!preferred && !workspace.defaultAIProvider) {
    for (const provider of [AIProvider.OPENROUTER, AIProvider.NVIDIA, AIProvider.OLLAMA]) {
      const fallback = envConfiguration(provider);
      if (fallback) return { ...configuredRecord(fallback), workspaceId };
    }
    throw new AppError(409, "AI_DEFAULT_PROVIDER_NOT_CONFIGURED", "Select a configured default AI provider in Settings → AI Providers before using AI generation or analysis.");
  }
  throw new AppError(409, "AI_PROVIDER_NOT_CONFIGURED", "The selected AI provider is not configured and enabled for this workspace.");
}

async function fallbackProvider(workspaceId: string, primary: AIProvider): Promise<ResolvedProvider | undefined> {
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { fallbackAIProvider: true, fallbackEnabled: true } });
  if (!workspace?.fallbackEnabled || !workspace.fallbackAIProvider || workspace.fallbackAIProvider === primary) return undefined;
  return enabledRecord(workspaceId, workspace.fallbackAIProvider);
}

export async function listProviderSettings(workspaceId: string) {
  const [workspace, saved] = await Promise.all([
    prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { defaultAIProvider: true, fallbackAIProvider: true, fallbackEnabled: true } }),
    prisma.aIProviderConfig.findMany({ where: { workspaceId }, select: { provider: true, model: true, baseUrl: true, encryptedApiKey: true, apiKeyLastFour: true, enabled: true, lastConnectionStatus: true, lastTestedAt: true, createdAt: true, updatedAt: true } }),
  ]);
  const byProvider = new Map(saved.map((item) => [item.provider, item]));
  return {
    providers: Object.values(AIProvider).map((provider) => {
      const item = byProvider.get(provider);
      if (!item) return { provider, label: providerMeta[provider].label, configured: false, enabled: false, status: "NOT_CONFIGURED" as const, model: null, baseUrl: provider === AIProvider.OLLAMA ? providerMeta[provider].baseUrl : null, apiKeyPreview: undefined, lastTestedAt: null };
      return { provider, label: providerMeta[provider].label, configured: provider === AIProvider.OLLAMA || Boolean(item.encryptedApiKey), enabled: item.enabled, status: connectionStatus(item), model: item.model, baseUrl: item.baseUrl ?? providerMeta[provider].baseUrl, apiKeyPreview: apiKeyPreview(item.apiKeyLastFour), lastTestedAt: item.lastTestedAt };
    }),
    defaultProvider: workspace.defaultAIProvider,
    fallbackProvider: workspace.fallbackAIProvider,
    fallbackEnabled: workspace.fallbackEnabled,
  };
}

export async function saveProviderConfig(workspaceId: string, input: ProviderInput) {
  const parsed = providerConfigSchema.parse(input);
  const baseUrl = providerUrl(parsed.provider, parsed.baseUrl);
  const existing = await prisma.aIProviderConfig.findUnique({ where: { workspaceId_provider: { workspaceId, provider: parsed.provider } } });
  if (parsed.provider !== AIProvider.OLLAMA && !parsed.apiKey && !existing?.encryptedApiKey) throw new AppError(400, "API_KEY_REQUIRED", "An API key is required for this provider.");
  const keyUpdate = parsed.apiKey ? { encryptedApiKey: encryptSecret(parsed.apiKey), apiKeyLastFour: parsed.apiKey.slice(-4) } : {};
  const config = await prisma.aIProviderConfig.upsert({
    where: { workspaceId_provider: { workspaceId, provider: parsed.provider } },
    create: { workspaceId, provider: parsed.provider, model: parsed.model, baseUrl, enabled: parsed.enabled, encryptedApiKey: parsed.provider === AIProvider.OLLAMA ? null : (keyUpdate.encryptedApiKey as string), apiKeyLastFour: parsed.provider === AIProvider.OLLAMA ? null : (keyUpdate.apiKeyLastFour as string | undefined) },
    update: { model: parsed.model, baseUrl, enabled: parsed.enabled, ...(parsed.provider === AIProvider.OLLAMA ? { encryptedApiKey: null, apiKeyLastFour: null } : keyUpdate) },
  });
  return { provider: config.provider, model: config.model, baseUrl: config.baseUrl, enabled: config.enabled };
}

export async function updateProviderConfig(workspaceId: string, provider: AIProvider, input: Partial<ProviderInput>) {
  const existing = await prisma.aIProviderConfig.findUnique({ where: { workspaceId_provider: { workspaceId, provider } } });
  if (!existing) throw new AppError(404, "PROVIDER_NOT_CONFIGURED", "Configure this provider before updating it.");
  const candidate = providerConfigSchema.partial().extend({ provider: providerSchema.optional() }).parse(input);
  if (candidate.provider && candidate.provider !== provider) throw new AppError(400, "PROVIDER_MISMATCH", "The provider cannot be changed in place.");
  const baseUrl = candidate.baseUrl ? providerUrl(provider, candidate.baseUrl) : existing.baseUrl;
  const keyUpdate = candidate.apiKey ? { encryptedApiKey: encryptSecret(candidate.apiKey), apiKeyLastFour: candidate.apiKey.slice(-4) } : {};
  return prisma.aIProviderConfig.update({ where: { workspaceId_provider: { workspaceId, provider } }, data: { ...(candidate.model ? { model: candidate.model } : {}), ...(candidate.enabled !== undefined ? { enabled: candidate.enabled } : {}), ...(baseUrl ? { baseUrl } : {}), ...(provider === AIProvider.OLLAMA ? { encryptedApiKey: null, apiKeyLastFour: null } : keyUpdate) }, select: { provider: true, model: true, baseUrl: true, enabled: true } });
}

export async function deleteProviderConfig(workspaceId: string, provider: AIProvider) {
  await prisma.aIProviderConfig.delete({ where: { workspaceId_provider: { workspaceId, provider } } }).catch(() => { throw new AppError(404, "PROVIDER_NOT_CONFIGURED", "Provider configuration not found."); });
  await prisma.workspace.update({ where: { id: workspaceId }, data: { ...(await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { defaultAIProvider: true, fallbackAIProvider: true } })).defaultAIProvider === provider ? { defaultAIProvider: null } : {}, ...(await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { fallbackAIProvider: true } })).fallbackAIProvider === provider ? { fallbackAIProvider: null, fallbackEnabled: false } : {} } });
}

async function safeProviderFetch(url: string, init: RequestInit): Promise<Response> {
  try { return await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(30_000) }); }
  catch { throw new AppError(502, "PROVIDER_UNREACHABLE", "The configured provider could not be reached."); }
}

function authorization(config: ProviderRecord): Record<string, string> {
  if (config.provider === AIProvider.OLLAMA) return {};
  if (!config.encryptedApiKey) throw new AppError(409, "AI_PROVIDER_NOT_CONFIGURED", "The selected provider does not have an API key.");
  return { Authorization: `Bearer ${decryptSecret(config.encryptedApiKey)}` };
}

async function providerModels(config: ProviderRecord): Promise<string[]> {
  const baseUrl = providerUrl(config.provider, config.baseUrl ?? undefined);
  const headers = authorization(config);
  const url = config.provider === AIProvider.OLLAMA ? `${baseUrl}/api/tags` : `${baseUrl}/models`;
  const response = await safeProviderFetch(url, { headers });
  if (response.status === 401 || response.status === 403) throw new AppError(401, "PROVIDER_AUTH_FAILED", `The ${providerMeta[config.provider].label} credentials were rejected.`);
  if (!response.ok) throw new AppError(502, "PROVIDER_MODELS_UNAVAILABLE", "Could not retrieve provider models. Enter a model manually.");
  const data = await response.json() as { data?: Array<{ id?: string }>; models?: Array<{ name?: string; model?: string }> };
  const models = config.provider === AIProvider.OLLAMA ? (data.models ?? []).map((model) => model.name ?? model.model ?? "") : (data.data ?? []).map((model) => model.id ?? "");
  return [...new Set(models.filter((model) => modelSchema.safeParse(model).success))].sort((a, b) => a.localeCompare(b));
}

export async function getProviderModels(workspaceId: string, provider: AIProvider): Promise<string[]> {
  const saved = await prisma.aIProviderConfig.findUnique({ where: { workspaceId_provider: { workspaceId, provider } }, select: { provider: true, model: true, baseUrl: true, encryptedApiKey: true, enabled: true } });
  const source = saved ?? (provider === AIProvider.OLLAMA ? { provider, model: "placeholder", baseUrl: providerMeta[provider].baseUrl, encryptedApiKey: null, enabled: true } : undefined);
  if (!source) throw new AppError(409, "PROVIDER_NOT_CONFIGURED", "Save provider credentials before loading models.");
  return providerModels(source);
}

export async function testProviderConnection(workspaceId: string, provider: AIProvider) {
  const saved = await prisma.aIProviderConfig.findUnique({ where: { workspaceId_provider: { workspaceId, provider } }, select: { provider: true, model: true, baseUrl: true, encryptedApiKey: true, enabled: true } });
  if (!saved || (provider !== AIProvider.OLLAMA && !saved.encryptedApiKey)) throw new AppError(409, "PROVIDER_NOT_CONFIGURED", "Configure this provider before testing it.");
  const baseUrl = providerUrl(provider, saved.baseUrl ?? undefined);
  try {
    const response = provider === AIProvider.OLLAMA
      ? await safeProviderFetch(`${baseUrl}/api/tags`, { headers: authorization(saved) })
      : await safeProviderFetch(`${baseUrl}/chat/completions`, { method: "POST", headers: { "Content-Type": "application/json", ...authorization(saved) }, body: JSON.stringify({ model: saved.model, max_tokens: 1, temperature: 0, messages: [{ role: "user", content: "ping" }] }) });
    if (response.status === 401 || response.status === 403) throw new AppError(401, "PROVIDER_AUTH_FAILED", `The ${providerMeta[provider].label} credentials were rejected.`);
    if (!response.ok) throw new AppError(502, "PROVIDER_CONNECTION_FAILED", `Could not connect to ${providerMeta[provider].label}.`);
    await prisma.aIProviderConfig.update({ where: { workspaceId_provider: { workspaceId, provider } }, data: { lastConnectionStatus: ProviderConnectionStatus.CONNECTED, lastTestedAt: new Date() } });
    return { connected: true, message: `${providerMeta[provider].label} connection successful.` };
  } catch (error) {
    await prisma.aIProviderConfig.update({ where: { workspaceId_provider: { workspaceId, provider } }, data: { lastConnectionStatus: ProviderConnectionStatus.FAILED, lastTestedAt: new Date() } }).catch(() => undefined);
    if (error instanceof AppError) throw error;
    throw new AppError(502, "PROVIDER_CONNECTION_FAILED", `Could not connect to ${providerMeta[provider].label}.`);
  }
}

export async function updateWorkspaceAISelection(workspaceId: string, input: { defaultProvider?: AIProvider | null; fallbackProvider?: AIProvider | null; fallbackEnabled?: boolean }) {
  const current = await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { defaultAIProvider: true, fallbackAIProvider: true, fallbackEnabled: true } });
  const next = { defaultProvider: input.defaultProvider === undefined ? current.defaultAIProvider : input.defaultProvider, fallbackProvider: input.fallbackProvider === undefined ? current.fallbackAIProvider : input.fallbackProvider, fallbackEnabled: input.fallbackEnabled === undefined ? current.fallbackEnabled : input.fallbackEnabled };
  for (const provider of [next.defaultProvider, next.fallbackProvider]) {
    if (!provider) continue;
    const saved = await prisma.aIProviderConfig.findUnique({ where: { workspaceId_provider: { workspaceId, provider } }, select: { provider: true, enabled: true, encryptedApiKey: true } });
    if (!saved || !saved.enabled || (saved.provider !== AIProvider.OLLAMA && !saved.encryptedApiKey)) throw new AppError(400, "PROVIDER_NOT_AVAILABLE", "Default and fallback providers must be configured and enabled.");
  }
  if (next.fallbackEnabled && (!next.defaultProvider || !next.fallbackProvider || next.defaultProvider === next.fallbackProvider)) throw new AppError(400, "INVALID_FALLBACK", "Fallback requires distinct configured default and fallback providers.");
  return prisma.workspace.update({ where: { id: workspaceId }, data: { defaultAIProvider: next.defaultProvider, fallbackAIProvider: next.fallbackProvider, fallbackEnabled: next.fallbackEnabled }, select: { defaultAIProvider: true, fallbackAIProvider: true, fallbackEnabled: true } });
}

async function invokeProvider(active: ResolvedProvider, system: string, user: string): Promise<{ provider: AIProvider; model: string; content: string }> {
  const baseUrl = providerUrl(active.provider, active.baseUrl ?? undefined);
  const headers: Record<string, string> = { "Content-Type": "application/json", ...authorization(active) };
  const url = active.provider === AIProvider.OLLAMA ? `${baseUrl}/api/chat` : `${baseUrl}/chat/completions`;
  const body = active.provider === AIProvider.OLLAMA
    ? { model: active.model, stream: false, format: "json", messages: [{ role: "system", content: system }, { role: "user", content: user }] }
    : { model: active.model, temperature: 0.1, max_tokens: 4000, response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: user }] };
  const response = await safeProviderFetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(45_000) });
  if (!response.ok) throw new AppError(response.status === 401 || response.status === 403 ? 401 : 502, response.status === 401 || response.status === 403 ? "PROVIDER_AUTH_FAILED" : "AI_PROVIDER_ERROR", response.status === 401 || response.status === 403 ? `The ${providerMeta[active.provider].label} credentials were rejected.` : "The configured AI provider returned an error.");
  const data = await response.json() as { choices?: Array<{ message?: { content?: string } }>; message?: { content?: string } };
  const content = active.provider === AIProvider.OLLAMA ? data.message?.content : data.choices?.[0]?.message?.content;
  if (!content) throw new AppError(502, "AI_PROVIDER_INVALID_RESPONSE", "The configured AI provider returned an empty response.");
  return { provider: active.provider, model: active.model, content };
}

async function complete(workspaceId: string, system: string, user: string): Promise<{ provider: AIProvider; model: string; content: string }> {
  const primary = await configuredProvider(workspaceId);
  try { return await invokeProvider(primary, system, user); }
  catch (error) {
    const fallback = await fallbackProvider(workspaceId, primary.provider);
    if (!fallback) throw error;
    return invokeProvider(fallback, system, user);
  }
}

function parseJson(content: string): unknown {
  const withoutFence = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(withoutFence); } catch { throw new AppError(502, "AI_PROVIDER_INVALID_RESPONSE", "The AI provider returned invalid structured output."); }
}

export function playwrightPreview(test: GeneratedTest): string {
  if (test.type === "API") return `test(${JSON.stringify(test.name)}, async ({ request }) => {\n  // Structured API request is executed by the AutoQA runner.\n});`;
  const steps = test.steps as Array<z.infer<typeof browserStepSchema>>;
  const lines = steps.map((step) => {
    if (step.action === "goto") return `  await page.goto(${JSON.stringify(step.url)});`;
    if (step.action === "click") return `  await page.locator(${JSON.stringify(step.selector)}).click();`;
    if (step.action === "fill") return `  await page.locator(${JSON.stringify(step.selector)}).fill(${JSON.stringify(step.value)});`;
    if (step.action === "expectText") return `  await expect(page.locator(${JSON.stringify(step.selector)})).toContainText(${JSON.stringify(step.text)});`;
    if (step.action === "expectUrl") return `  await expect(page).toHaveURL(${JSON.stringify(step.url)});`;
    return "  await page.screenshot({ path: 'screenshot.png' });";
  });
  return `test(${JSON.stringify(test.name)}, async ({ page }) => {\n${lines.join("\n")}\n});`;
}

export async function generateTests(workspaceId: string, baseUrl: string, instructions: string, discovery: unknown): Promise<{ provider: AIProvider; model: string; tests: GeneratedTest[] }> {
  const system = "You create safe, structured QA test definitions. Return only a JSON object with a tests array. Each test must have name, description, type (BROWSER or API), and steps. BROWSER steps are an array of goto/click/fill/expectText/expectUrl/screenshot objects. API steps are an object with method, url, headers, query, optional body, expectedStatus, and assertions. Base all proposed tests only on the supplied discovery evidence. Do not return executable code, markdown, credentials, or URLs outside the supplied application origin.";
  const response = await complete(workspaceId, system, `Application URL: ${baseUrl}\nInstructions: ${instructions}\nDiscovery evidence: ${JSON.stringify(discovery)}`);
  const parsed = generatedTestsSchema.safeParse(parseJson(response.content));
  if (!parsed.success) throw new AppError(502, "AI_PROVIDER_INVALID_RESPONSE", "The AI provider returned test data that did not meet the required schema.");
  return { ...response, tests: parsed.data.tests };
}

export async function analyzeFailure(workspaceId: string, context: Record<string, unknown>) {
  const system = "You analyze a failed QA test. Return only JSON with summary, rootCause, severity (LOW, MEDIUM, HIGH, CRITICAL), suggestedFix, and confidence (number from 0 through 1). Do not expose secrets.";
  const response = await complete(workspaceId, system, JSON.stringify(context));
  const analysis = z.object({ summary: z.string().min(1).max(2000), rootCause: z.string().min(1).max(3000), severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]), suggestedFix: z.string().min(1).max(3000), confidence: z.number().min(0).max(1) }).safeParse(parseJson(response.content));
  if (!analysis.success) throw new AppError(502, "AI_PROVIDER_INVALID_RESPONSE", "The AI provider returned an invalid failure analysis.");
  return { provider: response.provider, model: response.model, ...analysis.data };
}
