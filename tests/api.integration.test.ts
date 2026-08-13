import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";

import { buildApp } from "../server/app.js";
import { generateTests } from "../server/ai.js";
import { prisma } from "../server/db.js";
import { encryptSecret, hashPassword, hashToken, randomToken } from "../server/security.js";

let app: FastifyInstance;
const password = "ValidPassw0rd";

function responseCookie(response: { headers: Record<string, string | string[] | undefined> }) {
  const header = response.headers["set-cookie"];
  return (Array.isArray(header) ? header[0] : header ?? "").split(";")[0];
}

async function createUser(name: string, email: string) {
  return prisma.user.create({ data: { name, email, passwordHash: await hashPassword(password), emailVerified: true } });
}

async function createWorkspace(ownerId: string, name = "QA workspace") {
  const workspace = await prisma.workspace.create({ data: { name, slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Math.random().toString(36).slice(2, 8)}`, ownerId } });
  await prisma.workspaceMember.create({ data: { workspaceId: workspace.id, userId: ownerId, role: "OWNER" } });
  return workspace;
}

let clientSequence = 10;
async function signIn(email: string) {
  clientSequence += 1;
  const response = await app.inject({ method: "POST", url: "/api/auth/login", remoteAddress: `203.0.113.${clientSequence}`, payload: { email, password } });
  expect(response.statusCode).toBe(200);
  return responseCookie(response);
}

async function waitForRun(cookie: string, runId: string) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const response = await app.inject({ method: "GET", url: `/api/runs/${runId}`, headers: { cookie } });
    const run = response.json<{ run: { status: string } }>().run;
    if (!["QUEUED", "RUNNING"].includes(run.status)) return run;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Run did not complete in time.");
}

beforeAll(async () => {
  app = await buildApp();
  await app.listen({ port: 8787, host: "127.0.0.1" });
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await prisma.workspace.deleteMany();
  await prisma.user.deleteMany();
});

describe("AutoQA backend integration", () => {
  it("registers an account, creates its owner workspace, verifies email, logs in, and resets its password", async () => {
    const registration = await app.inject({ method: "POST", url: "/api/auth/register", payload: { name: "Ada Lovelace", email: "ada@example.test", password } });
    expect(registration.statusCode).toBe(201);
    const registered = registration.json<{ user: { id: string; emailVerified: boolean }; workspace: { id: string; ownerId: string } }>();
    expect(registered.user.emailVerified).toBe(false);
    expect(registered.workspace.ownerId).toBe(registered.user.id);
    expect(await prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: registered.workspace.id, userId: registered.user.id } } })).toMatchObject({ role: "OWNER" });

    const verificationToken = randomToken();
    await prisma.authToken.create({ data: { userId: registered.user.id, type: "EMAIL_VERIFICATION", tokenHash: hashToken(verificationToken), expiresAt: new Date(Date.now() + 60_000) } });
    const verification = await app.inject({ method: "POST", url: "/api/auth/verify-email", payload: { token: verificationToken } });
    expect(verification.statusCode).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: registered.user.id } })).emailVerified).toBe(true);

    const wrongLogin = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "ada@example.test", password: "incorrect" } });
    expect(wrongLogin.statusCode).toBe(401);
    const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "ada@example.test", password } });
    expect(login.statusCode).toBe(200);
    const loginCookie = responseCookie(login);
    expect(loginCookie).toContain("autoqa_session=");
    const logout = await app.inject({ method: "POST", url: "/api/auth/logout", headers: { cookie: loginCookie } });
    expect(logout.statusCode).toBe(204);
    const revokedSession = await app.inject({ method: "GET", url: "/api/auth/me", headers: { cookie: loginCookie } });
    expect(revokedSession.statusCode).toBe(401);

    const resetToken = randomToken();
    await prisma.authToken.create({ data: { userId: registered.user.id, type: "PASSWORD_RESET", tokenHash: hashToken(resetToken), expiresAt: new Date(Date.now() + 60_000) } });
    const reset = await app.inject({ method: "POST", url: "/api/auth/reset-password", payload: { token: resetToken, password: "RenewedPassw0rd" } });
    expect(reset.statusCode).toBe(200);
    const refreshedLogin = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "ada@example.test", password: "RenewedPassw0rd" } });
    expect(refreshedLogin.statusCode).toBe(200);
  });

  it("enforces workspace roles and isolation for projects", async () => {
    const owner = await createUser("Owner", "owner@example.test");
    const viewer = await createUser("Viewer", "viewer@example.test");
    const outsider = await createUser("Outsider", "outsider@example.test");
    const workspace = await createWorkspace(owner.id);
    await prisma.workspaceMember.create({ data: { workspaceId: workspace.id, userId: viewer.id, role: "VIEWER" } });
    const ownerCookie = await signIn(owner.email);
    const viewerCookie = await signIn(viewer.email);
    const outsiderCookie = await signIn(outsider.email);

    const forbidden = await app.inject({ method: "POST", url: "/api/projects", headers: { cookie: viewerCookie }, payload: { workspaceId: workspace.id, name: "Blocked", baseUrl: "http://127.0.0.1:8787", environment: "test" } });
    expect(forbidden.statusCode).toBe(403);
    const created = await app.inject({ method: "POST", url: "/api/projects", headers: { cookie: ownerCookie }, payload: { workspaceId: workspace.id, name: "Owner project", baseUrl: "http://127.0.0.1:8787", environment: "test" } });
    expect(created.statusCode).toBe(200);
    const projectId = created.json<{ project: { id: string } }>().project.id;
    const invisible = await app.inject({ method: "GET", url: `/api/projects/${projectId}`, headers: { cookie: outsiderCookie } });
    expect(invisible.statusCode).toBe(404);
  });

  it("creates, accepts, and rejects duplicate or expired invitations", async () => {
    const owner = await createUser("Owner", "invite-owner@example.test");
    const invitee = await createUser("Invitee", "invitee@example.test");
    const workspace = await createWorkspace(owner.id, "Invited workspace");
    const ownerCookie = await signIn(owner.email);
    const inviteeCookie = await signIn(invitee.email);
    const invite = await app.inject({ method: "POST", url: `/api/workspaces/${workspace.id}/invitations`, headers: { cookie: ownerCookie }, payload: { email: invitee.email, role: "MEMBER" } });
    expect(invite.statusCode).toBe(200);
    const duplicate = await app.inject({ method: "POST", url: `/api/workspaces/${workspace.id}/invitations`, headers: { cookie: ownerCookie }, payload: { email: invitee.email, role: "MEMBER" } });
    expect(duplicate.statusCode).toBe(409);

    const pending = await prisma.invitation.findFirstOrThrow({ where: { workspaceId: workspace.id, email: invitee.email } });
    const rawToken = randomToken();
    await prisma.invitation.update({ where: { id: pending.id }, data: { tokenHash: hashToken(rawToken) } });
    const accepted = await app.inject({ method: "POST", url: `/api/invitations/${rawToken}/accept`, headers: { cookie: inviteeCookie } });
    expect(accepted.statusCode).toBe(200);
    expect(await prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: workspace.id, userId: invitee.id } } })).toMatchObject({ role: "MEMBER" });
    const tokenReuse = await app.inject({ method: "POST", url: `/api/invitations/${rawToken}/accept`, headers: { cookie: inviteeCookie } });
    expect(tokenReuse.statusCode).toBe(400);

    const expiredToken = randomToken();
    await prisma.invitation.create({ data: { workspaceId: workspace.id, email: "expired@example.test", role: "MEMBER", invitedById: owner.id, tokenHash: hashToken(expiredToken), expiresAt: new Date(Date.now() - 60_000) } });
    const expired = await app.inject({ method: "GET", url: `/api/invitations/${expiredToken}` });
    expect(expired.statusCode).toBe(404);
  });

  it("performs project, suite, and test-case CRUD with server-side validation", async () => {
    const owner = await createUser("Builder", "builder@example.test");
    const workspace = await createWorkspace(owner.id);
    const cookie = await signIn(owner.email);
    const projectResponse = await app.inject({ method: "POST", url: "/api/projects", headers: { cookie }, payload: { workspaceId: workspace.id, name: "API target", baseUrl: "http://127.0.0.1:8787", environment: "test" } });
    const projectId = projectResponse.json<{ project: { id: string } }>().project.id;
    const suiteResponse = await app.inject({ method: "POST", url: `/api/projects/${projectId}/suites`, headers: { cookie }, payload: { name: "Health API", type: "API" } });
    expect(suiteResponse.statusCode).toBe(200);
    const suiteId = suiteResponse.json<{ suite: { id: string } }>().suite.id;
    const testResponse = await app.inject({ method: "POST", url: `/api/suites/${suiteId}/tests`, headers: { cookie }, payload: { name: "Health check", type: "API", steps: { method: "GET", url: "/health", headers: {}, query: {}, expectedStatus: 200, assertions: [{ path: "ok", equals: true }] } } });
    expect(testResponse.statusCode).toBe(200);
    const testId = testResponse.json<{ test: { id: string } }>().test.id;
    const update = await app.inject({ method: "PATCH", url: `/api/tests/${testId}`, headers: { cookie }, payload: { name: "Healthy service" } });
    expect(update.statusCode).toBe(200);
    const deleted = await app.inject({ method: "DELETE", url: `/api/tests/${testId}`, headers: { cookie } });
    expect(deleted.statusCode).toBe(204);
  });

  it("runs a persisted API test asynchronously and stores a real result", async () => {
    const owner = await createUser("Runner", "runner@example.test");
    const workspace = await createWorkspace(owner.id);
    const cookie = await signIn(owner.email);
    const project = await prisma.project.create({ data: { workspaceId: workspace.id, name: "Local API", baseUrl: "http://127.0.0.1:8787", environment: "test" } });
    const suite = await prisma.testSuite.create({ data: { projectId: project.id, name: "Health suite", type: "API" } });
    await prisma.testCase.create({ data: { suiteId: suite.id, name: "Health endpoint", type: "API", steps: { method: "GET", url: "/health", headers: {}, query: {}, expectedStatus: 200, assertions: [{ path: "ok", equals: true }] } } });
    const queued = await app.inject({ method: "POST", url: "/api/runs", headers: { cookie }, payload: { projectId: project.id, suiteId: suite.id } });
    expect(queued.statusCode).toBe(202);
    const runId = queued.json<{ run: { id: string } }>().run.id;
    expect((await waitForRun(cookie, runId)).status).toBe("PASSED");
    const results = await app.inject({ method: "GET", url: `/api/runs/${runId}/results`, headers: { cookie } });
    expect(results.statusCode).toBe(200);
    expect(results.json<{ results: Array<{ status: string; response: { status: number } }> }>().results).toMatchObject([{ status: "PASSED", response: { status: 200 } }]);
  });

  it("runs only the requested test case through the single-test run endpoint", async () => {
    const owner = await createUser("Direct runner", "direct-runner@example.test");
    const workspace = await createWorkspace(owner.id);
    const cookie = await signIn(owner.email);
    const project = await prisma.project.create({ data: { workspaceId: workspace.id, name: "Direct target", baseUrl: "http://127.0.0.1:8787", environment: "test" } });
    const suite = await prisma.testSuite.create({ data: { projectId: project.id, name: "Direct suite", type: "API" } });
    const passing = await prisma.testCase.create({ data: { suiteId: suite.id, name: "Requested health check", type: "API", steps: { method: "GET", url: "/health", headers: {}, query: {}, expectedStatus: 200, assertions: [] } } });
    await prisma.testCase.create({ data: { suiteId: suite.id, name: "Unrequested failure", type: "API", steps: { method: "GET", url: "/health", headers: {}, query: {}, expectedStatus: 418, assertions: [] } } });
    const queued = await app.inject({ method: "POST", url: `/api/tests/${passing.id}/run`, headers: { cookie } });
    expect(queued.statusCode).toBe(202);
    const runId = queued.json<{ run: { id: string } }>().run.id;
    expect((await waitForRun(cookie, runId)).status).toBe("PASSED");
    const results = await app.inject({ method: "GET", url: `/api/runs/${runId}/results`, headers: { cookie } });
    expect(results.json<{ results: Array<{ testCase: { id: string } }> }>().results).toHaveLength(1);
    expect(results.json<{ results: Array<{ testCase: { id: string } }> }>().results[0].testCase.id).toBe(passing.id);
  });

  it("returns an explicit configuration failure instead of fake AI output", async () => {
    const owner = await createUser("AI owner", "ai@example.test");
    const workspace = await createWorkspace(owner.id);
    const cookie = await signIn(owner.email);
    const project = await prisma.project.create({ data: { workspaceId: workspace.id, name: "AI project", baseUrl: "http://127.0.0.1:8787", environment: "test" } });
    const suite = await prisma.testSuite.create({ data: { projectId: project.id, name: "AI suite", type: "BROWSER" } });
    const generation = await app.inject({ method: "POST", url: "/api/ai/generate-tests", headers: { cookie }, payload: { projectId: project.id, suiteId: suite.id, instructions: "Create a health check test" } });
    expect(generation.statusCode).toBe(409);
    expect(generation.json<{ error: { code: string } }>().error.code).toBe("AI_DEFAULT_PROVIDER_NOT_CONFIGURED");
  });

  it("secures workspace provider configuration, discovery, testing, defaults, and role boundaries", async () => {
    const owner = await createUser("Provider owner", "provider-owner@example.test");
    const admin = await createUser("Provider admin", "provider-admin@example.test");
    const member = await createUser("Provider member", "provider-member@example.test");
    const viewer = await createUser("Provider viewer", "provider-viewer@example.test");
    const outsider = await createUser("Provider outsider", "provider-outsider@example.test");
    const workspace = await createWorkspace(owner.id, "Provider workspace");
    const otherWorkspace = await createWorkspace(outsider.id, "Other workspace");
    await prisma.workspaceMember.createMany({ data: [
      { workspaceId: workspace.id, userId: admin.id, role: "ADMIN" },
      { workspaceId: workspace.id, userId: member.id, role: "MEMBER" },
      { workspaceId: workspace.id, userId: viewer.id, role: "VIEWER" },
    ] });
    const ownerCookie = await signIn(owner.email);
    const adminCookie = await signIn(admin.email);
    const memberCookie = await signIn(member.email);
    const viewerCookie = await signIn(viewer.email);
    const outsiderCookie = await signIn(outsider.email);
    const ownerHeaders = { cookie: ownerCookie, "x-autoqa-workspace": workspace.id };

    const openRouter = await app.inject({ method: "POST", url: "/api/settings/ai-providers", headers: ownerHeaders, payload: { provider: "OPENROUTER", model: "openai/gpt-4o-mini", apiKey: "openrouter-secret-7f42" } });
    expect(openRouter.statusCode).toBe(201);
    const persisted = await prisma.aIProviderConfig.findUniqueOrThrow({ where: { workspaceId_provider: { workspaceId: workspace.id, provider: "OPENROUTER" } } });
    expect(persisted.encryptedApiKey).not.toContain("openrouter-secret-7f42");
    expect(persisted.apiKeyLastFour).toBe("7f42");

    const listing = await app.inject({ method: "GET", url: "/api/settings/ai-providers", headers: ownerHeaders });
    expect(listing.statusCode).toBe(200);
    expect(listing.body).not.toContain("openrouter-secret-7f42");
    expect(listing.json<{ data: { providers: Array<{ provider: string; apiKeyPreview?: string; status: string }> } }>().data.providers.find((provider) => provider.provider === "OPENROUTER")).toMatchObject({ apiKeyPreview: "••••••••7f42", status: "NOT_CONFIGURED" });

    const forbiddenPayload = { provider: "NVIDIA", model: "meta/llama-3.1-8b-instruct", apiKey: "nvidia-secret-abcd" };
    expect((await app.inject({ method: "POST", url: "/api/settings/ai-providers", headers: { cookie: memberCookie, "x-autoqa-workspace": workspace.id }, payload: forbiddenPayload })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/api/settings/ai-providers", headers: { cookie: viewerCookie, "x-autoqa-workspace": workspace.id }, payload: forbiddenPayload })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/api/settings/ai-providers", headers: { cookie: outsiderCookie, "x-autoqa-workspace": workspace.id }, payload: forbiddenPayload })).statusCode).toBe(404);
    expect((await app.inject({ method: "POST", url: "/api/settings/ai-providers", headers: { cookie: adminCookie, "x-autoqa-workspace": workspace.id }, payload: forbiddenPayload })).statusCode).toBe(201);
    expect((await app.inject({ method: "GET", url: "/api/settings/ai-providers", headers: { cookie: outsiderCookie, "x-autoqa-workspace": otherWorkspace.id } })).body).not.toContain("openrouter-secret-7f42");

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("/models")) return new Response(JSON.stringify({ data: [{ id: "openai/gpt-4o-mini" }], models: [{ name: "qwen2.5:3b" }] }), { status: 200, headers: { "Content-Type": "application/json" } });
      return new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }], message: { content: "{}" } }), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as typeof fetch;
    try {
      const models = await app.inject({ method: "GET", url: "/api/settings/ai-providers/OPENROUTER/models", headers: ownerHeaders });
      expect(models.statusCode).toBe(200);
      expect(models.json<{ data: { models: string[] } }>().data.models).toContain("openai/gpt-4o-mini");
      const tested = await app.inject({ method: "POST", url: "/api/settings/ai-providers/OPENROUTER/test", headers: ownerHeaders });
      expect(tested.statusCode).toBe(200);
      expect(tested.json<{ data: { connected: boolean } }>().data.connected).toBe(true);
    } finally { globalThis.fetch = originalFetch; }

    expect((await app.inject({ method: "POST", url: "/api/settings/ai-providers", headers: ownerHeaders, payload: { provider: "OLLAMA", model: "qwen2.5:3b", baseUrl: "http://localhost:11434" } })).statusCode).toBe(201);
    const selected = await app.inject({ method: "PATCH", url: "/api/settings/ai/default", headers: ownerHeaders, payload: { defaultProvider: "OPENROUTER", fallbackProvider: "OLLAMA", fallbackEnabled: true } });
    expect(selected.statusCode).toBe(200);
    expect(selected.json<{ data: { defaultAIProvider: string; fallbackAIProvider: string; fallbackEnabled: boolean } }>().data).toMatchObject({ defaultAIProvider: "OPENROUTER", fallbackAIProvider: "OLLAMA", fallbackEnabled: true });

    const disabled = await app.inject({ method: "PATCH", url: "/api/settings/ai-providers/NVIDIA", headers: ownerHeaders, payload: { enabled: false } });
    expect(disabled.statusCode).toBe(200);
    const afterDisabled = await app.inject({ method: "GET", url: "/api/settings/ai-providers", headers: ownerHeaders });
    expect(afterDisabled.json<{ data: { providers: Array<{ provider: string; status: string }> } }>().data.providers.find((provider) => provider.provider === "NVIDIA")?.status).toBe("DISABLED");
  });
});


describe("workspace AI provider selection", () => {
  it("requires a default, uses its selected model, and uses the configured fallback only after primary failure", async () => {
    const owner = await createUser("Selection owner", "selection-owner@example.test");
    const workspace = await createWorkspace(owner.id, "Selection workspace");
    await prisma.aIProviderConfig.createMany({ data: [
      { workspaceId: workspace.id, provider: "OPENROUTER", model: "openai/gpt-4o-mini", encryptedApiKey: encryptSecret("primary-secret"), apiKeyLastFour: "cret", enabled: true, baseUrl: "https://openrouter.ai/api/v1" },
      { workspaceId: workspace.id, provider: "OLLAMA", model: "qwen2.5:3b", enabled: true, baseUrl: "http://localhost:11434" },
    ] });

    await expect(generateTests(workspace.id, "https://example.test", "Create a homepage smoke test", { links: [] })).rejects.toMatchObject({ code: "AI_DEFAULT_PROVIDER_NOT_CONFIGURED" });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const payload = { tests: [{ name: "Home page", type: "BROWSER", steps: [{ action: "goto", url: "/" }] }] };
      if (url.includes("openrouter")) {
        expect(new Headers(init?.headers).get("authorization")).toBe("Bearer primary-secret");
        return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(payload) } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ message: { content: JSON.stringify(payload) } }), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as typeof fetch;
    try {
      await prisma.workspace.update({ where: { id: workspace.id }, data: { defaultAIProvider: "OPENROUTER" } });
      const primary = await generateTests(workspace.id, "https://example.test", "Create a homepage smoke test", { links: [] });
      expect(primary).toMatchObject({ provider: "OPENROUTER", model: "openai/gpt-4o-mini" });

      globalThis.fetch = (async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes("openrouter")) return new Response("unavailable", { status: 502 });
        return new Response(JSON.stringify({ message: { content: JSON.stringify({ tests: [{ name: "Fallback smoke", type: "BROWSER", steps: [{ action: "goto", url: "/" }] }] }) } }), { status: 200, headers: { "Content-Type": "application/json" } });
      }) as typeof fetch;
      await prisma.workspace.update({ where: { id: workspace.id }, data: { fallbackAIProvider: "OLLAMA", fallbackEnabled: true } });
      const fallback = await generateTests(workspace.id, "https://example.test", "Create a homepage smoke test", { links: [] });
      expect(fallback).toMatchObject({ provider: "OLLAMA", model: "qwen2.5:3b" });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
