import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { Prisma, ProjectStatus, RunTrigger, SuiteStatus, SuiteType, TestCaseSource, TestCaseStatus, TestRunStatus, WorkspaceRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";

import { analyzeFailure, configuredProvider, deleteProviderConfig, generateTests, getProviderModels, listProviderSettings, playwrightPreview, providerConfigSchema, providerSchema, saveProviderConfig, testCreationSchema, testProviderConnection, updateProviderConfig, updateWorkspaceAISelection } from "./ai.js";
import { authenticate, clearSession, currentUserId, projectAccess, requireWorkspaceRole, runAccess, setSession, suiteAccess, testAccess, workspaceMembership } from "./auth.js";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { sendEmail } from "./email.js";
import { emitRunEvent, subscribeToRun } from "./events.js";
import { cancelRun, enqueueRun, inspectProjectTarget, validateProjectTarget } from "./runner.js";
import { AppError, hashPassword, hashToken, randomToken, redact, slugify, verifyPassword } from "./security.js";

const emailSchema = z.string().trim().email().max(320).transform((value) => value.toLowerCase());
const passwordSchema = z.string().min(8).max(256).refine((value) => /[A-Z]/.test(value) && /\d/.test(value), "Password must include at least one uppercase letter and one number.");
const workspaceIdSchema = z.string().cuid();
const idSchema = z.string().cuid();
const urlSchema = z.string().url().max(2048);
const jsonValue = z.unknown();

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError(400, "VALIDATION_ERROR", "Request validation failed.", result.error.flatten());
  return result.data;
}

function cleanUser(user: { id: string; name: string; email: string; emailVerified: boolean; avatar: string | null; createdAt: Date; lastLoginAt: Date | null }) {
  return { id: user.id, name: user.name, email: user.email, emailVerified: user.emailVerified, avatar: user.avatar, createdAt: user.createdAt, lastLoginAt: user.lastLoginAt };
}

async function settingsWorkspace(request: import("fastify").FastifyRequest) {
  const raw = request.headers["x-autoqa-workspace"];
  if (Array.isArray(raw) || (raw !== undefined && !workspaceIdSchema.safeParse(raw).success)) throw new AppError(400, "WORKSPACE_HEADER_REQUIRED", "Provide a valid X-AutoQA-Workspace header.");
  const userId = currentUserId(request);
  if (raw) return workspaceMembership(userId, raw);
  const membership = await prisma.workspaceMember.findFirst({ where: { userId }, include: { workspace: true }, orderBy: { createdAt: "asc" } });
  if (!membership) throw new AppError(404, "WORKSPACE_NOT_FOUND", "No workspace is available for this account.");
  return membership;
}

async function uniqueWorkspaceSlug(name: string): Promise<string> {
  const base = slugify(name);
  const match = await prisma.workspace.findFirst({ where: { slug: base }, select: { id: true } });
  return match ? `${base}-${randomUUID().slice(0, 8)}` : base;
}

function frontendLink(path: string, token: string): string {
  const base = config.FRONTEND_URL.replace(/\/$/, "");
  return `${base}${path}?token=${encodeURIComponent(token)}`;
}

async function createAuthToken(userId: string, type: "EMAIL_VERIFICATION" | "PASSWORD_RESET", minutes: number) {
  const token = randomToken();
  await prisma.authToken.deleteMany({ where: { userId, type, usedAt: null } });
  await prisma.authToken.create({ data: { userId, type, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + minutes * 60_000) } });
  return token;
}

async function useAuthToken(token: string, type: "EMAIL_VERIFICATION" | "PASSWORD_RESET") {
  const authToken = await prisma.authToken.findFirst({ where: { tokenHash: hashToken(token), type, usedAt: null, expiresAt: { gt: new Date() } }, include: { user: true } });
  if (!authToken) throw new AppError(400, "INVALID_OR_EXPIRED_TOKEN", "This token is invalid or has expired.");
  await prisma.authToken.update({ where: { id: authToken.id }, data: { usedAt: new Date() } });
  return authToken.user;
}

function runSummary(run: { id: string; status: TestRunStatus; trigger: RunTrigger; createdAt: Date; startedAt: Date | null; completedAt: Date | null; duration: number | null; totalTests: number; passedTests: number; failedTests: number; skippedTests: number; suite?: { id: string; name: string } | null }) {
  return { ...run, suite: run.suite ?? null };
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

function percentile(values: number[], rank: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(rank * sorted.length) - 1))];
}

async function metrics(workspaceId: string) {
  const [totalTests, results, runs] = await Promise.all([
    prisma.testCase.count({ where: { suite: { project: { workspaceId } }, status: TestCaseStatus.ACTIVE } }),
    prisma.testResult.findMany({ where: { run: { project: { workspaceId } } }, select: { status: true, duration: true, createdAt: true, testCaseId: true }, orderBy: { createdAt: "desc" }, take: 4000 }),
    prisma.testRun.findMany({ where: { project: { workspaceId } }, select: { id: true, status: true, duration: true, createdAt: true, totalTests: true, passedTests: true, failedTests: true, skippedTests: true }, orderBy: { createdAt: "desc" }, take: 2000 }),
  ]);
  const completed = results.filter((result) => ["PASSED", "FAILED", "SKIPPED", "ERROR"].includes(result.status));
  const useRunAggregation = completed.length === 0 && runs.length > 0;
  let passed = completed.filter((result) => result.status === "PASSED").length;
  let failed = completed.filter((result) => result.status === "FAILED" || result.status === "ERROR").length;
  let skipped = completed.filter((result) => result.status === "SKIPPED").length;
  let durations = completed.flatMap((result) => result.duration === null ? [] : [result.duration]);
  if (useRunAggregation) {
    passed = runs.reduce((sum, run) => sum + (run.passedTests ?? 0), 0);
    failed = runs.reduce((sum, run) => sum + (run.failedTests ?? 0), 0);
    skipped = runs.reduce((sum, run) => sum + (run.skippedTests ?? 0), 0);
    const runDurations = runs.flatMap((run) => run.duration === null ? [] : [run.duration]);
    if (runDurations.length) durations = runDurations;
  }
  const history = new Map<string, string[]>();
  for (const result of results) {
    const list = history.get(result.testCaseId) ?? [];
    if (list.length < 10) list.push(result.status);
    history.set(result.testCaseId, list);
  }
  const flakyTests = [...history.values()].filter((statuses) => statuses.length >= 4 && statuses.includes("PASSED") && statuses.some((status) => status === "FAILED" || status === "ERROR")).length;
  const totalCompleted = passed + failed + skipped;
  return {
    totalTests,
    passingTests: passed,
    failingTests: failed,
    skippedTests: skipped,
    totalRuns: runs.length,
    successRate: totalCompleted ? Math.round((passed / totalCompleted) * 1000) / 10 : 0,
    failureRate: totalCompleted ? Math.round((failed / totalCompleted) * 1000) / 10 : 0,
    averageDuration: durations.length ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length) : 0,
    medianDuration: median(durations),
    p95Duration: percentile(durations, 0.95),
    flakyTests,
    runs,
    results,
  };
}

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  app.get("/healthz", async () => ({ status: "ok" }));
app.get("/health", async () => ({ status: "ok" }));

  app.post("/api/auth/register", { config: { rateLimit: { max: 6, timeWindow: "1 hour" } } }, async (request, reply) => {
    const input = parse(z.object({ name: z.string().trim().min(2).max(120), email: emailSchema, password: passwordSchema, remember: z.boolean().optional().default(true) }), request.body);
    const existing = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
    if (existing) throw new AppError(409, "EMAIL_ALREADY_REGISTERED", "An account with this email already exists.");
    const passwordHash = await hashPassword(input.password);
    const workspaceName = `${input.name.split(" ")[0]}'s workspace`;
    const workspaceSlug = await uniqueWorkspaceSlug(workspaceName);
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { name: input.name, email: input.email, passwordHash } });
      const workspace = await tx.workspace.create({ data: { name: workspaceName, slug: workspaceSlug, ownerId: user.id } });
      await tx.workspaceMember.create({ data: { workspaceId: workspace.id, userId: user.id, role: WorkspaceRole.OWNER } });
      return { user, workspace };
    });
    const verificationToken = await createAuthToken(created.user.id, "EMAIL_VERIFICATION", 24 * 60);
    const email = await sendEmail("verification", created.user.email, { name: created.user.name, link: frontendLink("/verify-email", verificationToken) });
    await setSession(reply, created.user.id, input.remember);
    return reply.code(201).send({ user: cleanUser(created.user), workspace: created.workspace, emailDelivery: email.delivery });
  });

  app.post("/api/auth/login", { config: { rateLimit: { max: 10, timeWindow: "15 minutes" } } }, async (request, reply) => {
    const input = parse(z.object({ email: emailSchema, password: z.string().min(1).max(256), remember: z.boolean().optional().default(true) }), request.body);
    const user = await prisma.user.findUnique({ where: { email: input.email } });
    const correctPassword = user ? await verifyPassword(input.password, user.passwordHash) : false;
    if (!user || !correctPassword) throw new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
    const updated = await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await setSession(reply, updated.id, input.remember);
    return { user: cleanUser(updated) };
  });

  app.post("/api/auth/logout", { preHandler: authenticate }, async (request, reply) => { await clearSession(request, reply); return reply.code(204).send(); });

  app.get("/api/auth/me", { preHandler: authenticate }, async (request) => {
    const user = await prisma.user.findUnique({ where: { id: currentUserId(request) }, include: { memberships: { include: { workspace: true }, orderBy: { createdAt: "asc" } } } });
    if (!user) throw new AppError(401, "UNAUTHENTICATED", "Your account no longer exists.");
    return { user: cleanUser(user), workspaces: user.memberships.map((member) => ({ ...member.workspace, role: member.role })) };
  });

  app.post("/api/auth/verify-email", { config: { rateLimit: { max: 10, timeWindow: "15 minutes" } } }, async (request) => {
    const { token } = parse(z.object({ token: z.string().min(32).max(256) }), request.body);
    const user = await useAuthToken(token, "EMAIL_VERIFICATION");
    await prisma.user.update({ where: { id: user.id }, data: { emailVerified: true } });
    return { verified: true };
  });

  app.post("/api/auth/resend-verification", { preHandler: authenticate, config: { rateLimit: { max: 4, timeWindow: "1 hour" } } }, async (request) => {
    const user = await prisma.user.findUnique({ where: { id: currentUserId(request) } });
    if (!user) throw new AppError(401, "UNAUTHENTICATED", "Authentication is required.");
    if (user.emailVerified) return { alreadyVerified: true };
    const token = await createAuthToken(user.id, "EMAIL_VERIFICATION", 24 * 60);
    const email = await sendEmail("verification", user.email, { name: user.name, link: frontendLink("/verify-email", token) });
    return { sent: true, emailDelivery: email.delivery };
  });

  app.post("/api/auth/forgot-password", { config: { rateLimit: { max: 4, timeWindow: "1 hour" } } }, async (request) => {
    const { email } = parse(z.object({ email: emailSchema }), request.body);
    const user = await prisma.user.findUnique({ where: { email } });
    if (user) {
      const token = await createAuthToken(user.id, "PASSWORD_RESET", 60);
      await sendEmail("password-reset", user.email, { name: user.name, link: frontendLink("/reset-password", token) });
    }
    return { accepted: true };
  });

  app.post("/api/auth/reset-password", { config: { rateLimit: { max: 6, timeWindow: "1 hour" } } }, async (request) => {
    const input = parse(z.object({ token: z.string().min(32).max(256), password: passwordSchema }), request.body);
    const user = await useAuthToken(input.token, "PASSWORD_RESET");
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(input.password) } }),
      prisma.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    return { reset: true };
  });

  app.get("/api/workspaces", { preHandler: authenticate }, async (request) => {
    const memberships = await prisma.workspaceMember.findMany({ where: { userId: currentUserId(request) }, include: { workspace: true }, orderBy: { createdAt: "asc" } });
    return { workspaces: memberships.map((membership) => ({ ...membership.workspace, role: membership.role })) };
  });

  app.post("/api/workspaces", { preHandler: authenticate }, async (request) => {
    const { name } = parse(z.object({ name: z.string().trim().min(2).max(120) }), request.body);
    const userId = currentUserId(request);
    const workspace = await prisma.workspace.create({ data: { name, slug: await uniqueWorkspaceSlug(name), ownerId: userId } });
    await prisma.workspaceMember.create({ data: { workspaceId: workspace.id, userId, role: WorkspaceRole.OWNER } });
    return { workspace: { ...workspace, role: WorkspaceRole.OWNER } };
  });

  app.get("/api/workspaces/:id", { preHandler: authenticate }, async (request) => {
    const { id } = parse(z.object({ id: workspaceIdSchema }), request.params);
    const membership = await workspaceMembership(currentUserId(request), id);
    const [members, projects] = await Promise.all([
      prisma.workspaceMember.findMany({ where: { workspaceId: id }, include: { user: { select: { id: true, name: true, email: true, avatar: true } } }, orderBy: { createdAt: "asc" } }),
      prisma.project.count({ where: { workspaceId: id } }),
    ]);
    return { workspace: { ...membership.workspace, role: membership.role, members, projectCount: projects } };
  });

  app.patch("/api/workspaces/:id", { preHandler: authenticate }, async (request) => {
    const { id } = parse(z.object({ id: workspaceIdSchema }), request.params);
    const input = parse(z.object({ name: z.string().trim().min(2).max(120).optional(), notificationConfig: jsonValue.optional(), executionConfig: jsonValue.optional() }).refine((value) => Object.keys(value).length > 0), request.body);
    await requireWorkspaceRole(currentUserId(request), id, WorkspaceRole.OWNER);
    const workspace = await prisma.workspace.update({ where: { id }, data: { ...(input.name ? { name: input.name } : {}), ...(input.notificationConfig !== undefined ? { notificationConfig: input.notificationConfig as Prisma.InputJsonValue } : {}), ...(input.executionConfig !== undefined ? { executionConfig: input.executionConfig as Prisma.InputJsonValue } : {}) } });
    return { workspace };
  });

  app.delete("/api/workspaces/:id", { preHandler: authenticate }, async (request, reply) => {
    const { id } = parse(z.object({ id: workspaceIdSchema }), request.params);
    await requireWorkspaceRole(currentUserId(request), id, WorkspaceRole.OWNER);
    await prisma.workspace.delete({ where: { id } });
    return reply.code(204).send();
  });

  app.post("/api/workspaces/:workspaceId/invitations", { preHandler: authenticate, config: { rateLimit: { max: 20, timeWindow: "1 hour" } } }, async (request) => {
    const { workspaceId } = parse(z.object({ workspaceId: workspaceIdSchema }), request.params);
    const input = parse(z.object({ email: emailSchema, role: z.enum([WorkspaceRole.ADMIN, WorkspaceRole.MEMBER, WorkspaceRole.VIEWER]) }), request.body);
    const inviterId = currentUserId(request);
    const membership = await requireWorkspaceRole(inviterId, workspaceId, WorkspaceRole.ADMIN);
    const existingMember = await prisma.workspaceMember.findFirst({ where: { workspaceId, user: { email: input.email } } });
    if (existingMember) throw new AppError(409, "ALREADY_MEMBER", "This person is already a workspace member.");
    const existingInvitation = await prisma.invitation.findFirst({ where: { workspaceId, email: input.email, acceptedAt: null, declinedAt: null, expiresAt: { gt: new Date() } } });
    if (existingInvitation) throw new AppError(409, "INVITATION_EXISTS", "A pending invitation already exists for this email address.");
    const token = randomToken();
    const invitation = await prisma.invitation.create({ data: { workspaceId, email: input.email, role: input.role, tokenHash: hashToken(token), invitedById: inviterId, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60_000) }, include: { workspace: true } });
    const email = await sendEmail("invitation", input.email, { workspaceName: membership.workspace.name, role: input.role, link: frontendLink("/invitations", token) });
    return { invitation: { id: invitation.id, email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt, createdAt: invitation.createdAt }, emailDelivery: email.delivery };
  });

  app.get("/api/workspaces/:workspaceId/invitations", { preHandler: authenticate }, async (request) => {
    const { workspaceId } = parse(z.object({ workspaceId: workspaceIdSchema }), request.params);
    await requireWorkspaceRole(currentUserId(request), workspaceId, WorkspaceRole.ADMIN);
    const invitations = await prisma.invitation.findMany({ where: { workspaceId }, select: { id: true, email: true, role: true, expiresAt: true, acceptedAt: true, declinedAt: true, createdAt: true, invitedBy: { select: { name: true, email: true } } }, orderBy: { createdAt: "desc" } });
    return { invitations };
  });

  app.delete("/api/workspaces/:workspaceId/invitations/:id", { preHandler: authenticate }, async (request, reply) => {
    const params = parse(z.object({ workspaceId: workspaceIdSchema, id: idSchema }), request.params);
    await requireWorkspaceRole(currentUserId(request), params.workspaceId, WorkspaceRole.ADMIN);
    const invitation = await prisma.invitation.findFirst({ where: { id: params.id, workspaceId: params.workspaceId } });
    if (!invitation) throw new AppError(404, "INVITATION_NOT_FOUND", "Invitation not found.");
    await prisma.invitation.delete({ where: { id: invitation.id } });
    return reply.code(204).send();
  });

  app.get("/api/invitations/:token", async (request) => {
    const { token } = parse(z.object({ token: z.string().min(32).max(256) }), request.params);
    const invitation = await prisma.invitation.findFirst({ where: { tokenHash: hashToken(token) }, include: { workspace: { select: { name: true } } } });
    if (!invitation || invitation.acceptedAt || invitation.declinedAt || invitation.expiresAt <= new Date()) throw new AppError(404, "INVITATION_NOT_FOUND", "Invitation not found or expired.");
    return { invitation: { email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt, workspaceName: invitation.workspace.name } };
  });

  app.post("/api/invitations/:token/accept", { preHandler: authenticate }, async (request) => {
    const { token } = parse(z.object({ token: z.string().min(32).max(256) }), request.params);
    const userId = currentUserId(request);
    const invitation = await prisma.invitation.findFirst({ where: { tokenHash: hashToken(token), acceptedAt: null, declinedAt: null, expiresAt: { gt: new Date() } } });
    if (!invitation) throw new AppError(400, "INVITATION_INVALID", "Invitation is invalid or expired.");
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.email !== invitation.email) throw new AppError(403, "INVITATION_EMAIL_MISMATCH", "Sign in with the invited email address to accept this invitation.");
    await prisma.$transaction(async (tx) => {
      await tx.workspaceMember.upsert({ where: { workspaceId_userId: { workspaceId: invitation.workspaceId, userId } }, create: { workspaceId: invitation.workspaceId, userId, role: invitation.role }, update: {} });
      await tx.invitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } });
    });
    return { accepted: true, workspaceId: invitation.workspaceId };
  });

  app.post("/api/invitations/:token/decline", async (request) => {
    const { token } = parse(z.object({ token: z.string().min(32).max(256) }), request.params);
    const invitation = await prisma.invitation.findFirst({ where: { tokenHash: hashToken(token), acceptedAt: null, declinedAt: null, expiresAt: { gt: new Date() } } });
    if (!invitation) throw new AppError(400, "INVITATION_INVALID", "Invitation is invalid or expired.");
    await prisma.invitation.update({ where: { id: invitation.id }, data: { declinedAt: new Date() } });
    return { declined: true };
  });

  app.get("/api/projects", { preHandler: authenticate }, async (request) => {
    const { workspaceId } = parse(z.object({ workspaceId: workspaceIdSchema }), request.query);
    await workspaceMembership(currentUserId(request), workspaceId);
    const projects = await prisma.project.findMany({ where: { workspaceId }, include: { _count: { select: { suites: true, runs: true } } }, orderBy: { updatedAt: "desc" } });
    return { projects };
  });

  app.post("/api/projects", { preHandler: authenticate }, async (request) => {
    const input = parse(z.object({ workspaceId: workspaceIdSchema, name: z.string().trim().min(2).max(160), description: z.string().trim().max(2000).optional(), baseUrl: urlSchema, environment: z.string().trim().min(1).max(80).default("development"), status: z.nativeEnum(ProjectStatus).optional() }), request.body);
    await requireWorkspaceRole(currentUserId(request), input.workspaceId, WorkspaceRole.ADMIN);
    await validateProjectTarget(input.baseUrl);
    const project = await prisma.project.create({ data: input });
    return { project };
  });

  app.get("/api/projects/:id", { preHandler: authenticate }, async (request) => {
    const { id } = parse(z.object({ id: idSchema }), request.params);
    const project = await projectAccess(currentUserId(request), id);
    const detailed = await prisma.project.findUnique({ where: { id: project.id }, include: { suites: { include: { _count: { select: { testCases: true } } }, orderBy: { createdAt: "desc" } }, _count: { select: { runs: true } } } });
    return { project: detailed };
  });

  app.patch("/api/projects/:id", { preHandler: authenticate }, async (request) => {
    const { id } = parse(z.object({ id: idSchema }), request.params);
    const input = parse(z.object({ name: z.string().trim().min(2).max(160).optional(), description: z.string().trim().max(2000).nullable().optional(), baseUrl: urlSchema.optional(), environment: z.string().trim().min(1).max(80).optional(), status: z.nativeEnum(ProjectStatus).optional() }).refine((value) => Object.keys(value).length > 0), request.body);
    await projectAccess(currentUserId(request), id, WorkspaceRole.ADMIN);
    if (input.baseUrl) await validateProjectTarget(input.baseUrl);
    const project = await prisma.project.update({ where: { id }, data: input });
    return { project };
  });

  app.delete("/api/projects/:id", { preHandler: authenticate }, async (request, reply) => {
    const { id } = parse(z.object({ id: idSchema }), request.params);
    await projectAccess(currentUserId(request), id, WorkspaceRole.ADMIN);
    await prisma.project.delete({ where: { id } });
    return reply.code(204).send();
  });

  app.get("/api/projects/:projectId/suites", { preHandler: authenticate }, async (request) => {
    const { projectId } = parse(z.object({ projectId: idSchema }), request.params);
    await projectAccess(currentUserId(request), projectId);
    const suites = await prisma.testSuite.findMany({ where: { projectId }, include: { _count: { select: { testCases: true } } }, orderBy: { updatedAt: "desc" } });
    return { suites };
  });

  app.post("/api/projects/:projectId/suites", { preHandler: authenticate }, async (request) => {
    const { projectId } = parse(z.object({ projectId: idSchema }), request.params);
    const input = parse(z.object({ name: z.string().trim().min(2).max(160), description: z.string().trim().max(2000).optional(), type: z.nativeEnum(SuiteType), status: z.nativeEnum(SuiteStatus).optional() }), request.body);
    await projectAccess(currentUserId(request), projectId, WorkspaceRole.ADMIN);
    const suite = await prisma.testSuite.create({ data: { ...input, projectId } });
    return { suite };
  });

  app.get("/api/suites/:id", { preHandler: authenticate }, async (request) => {
    const { id } = parse(z.object({ id: idSchema }), request.params);
    await suiteAccess(currentUserId(request), id);
    const suite = await prisma.testSuite.findUnique({ where: { id }, include: { testCases: { orderBy: { updatedAt: "desc" } }, project: { select: { id: true, name: true, baseUrl: true, workspaceId: true } } } });
    return { suite };
  });

  app.patch("/api/suites/:id", { preHandler: authenticate }, async (request) => {
    const { id } = parse(z.object({ id: idSchema }), request.params);
    const input = parse(z.object({ name: z.string().trim().min(2).max(160).optional(), description: z.string().trim().max(2000).nullable().optional(), type: z.nativeEnum(SuiteType).optional(), status: z.nativeEnum(SuiteStatus).optional() }).refine((value) => Object.keys(value).length > 0), request.body);
    await suiteAccess(currentUserId(request), id, WorkspaceRole.ADMIN);
    const suite = await prisma.testSuite.update({ where: { id }, data: input });
    return { suite };
  });

  app.delete("/api/suites/:id", { preHandler: authenticate }, async (request, reply) => {
    const { id } = parse(z.object({ id: idSchema }), request.params);
    await suiteAccess(currentUserId(request), id, WorkspaceRole.ADMIN);
    await prisma.testSuite.delete({ where: { id } });
    return reply.code(204).send();
  });

  app.get("/api/suites/:suiteId/tests", { preHandler: authenticate }, async (request) => {
    const { suiteId } = parse(z.object({ suiteId: idSchema }), request.params);
    await suiteAccess(currentUserId(request), suiteId);
    const tests = await prisma.testCase.findMany({ where: { suiteId }, orderBy: { updatedAt: "desc" } });
    return { tests };
  });

  app.post("/api/suites/:suiteId/tests", { preHandler: authenticate }, async (request) => {
    const { suiteId } = parse(z.object({ suiteId: idSchema }), request.params);
    const input = parse(testCreationSchema.extend({ source: z.nativeEnum(TestCaseSource).optional(), generatedByAI: z.boolean().optional(), status: z.nativeEnum(TestCaseStatus).optional() }), request.body);
    await suiteAccess(currentUserId(request), suiteId, WorkspaceRole.MEMBER);
    const testCase = await prisma.testCase.create({ data: { suiteId, name: input.name, description: input.description, type: input.type, steps: input.steps as Prisma.InputJsonValue, source: input.source ?? TestCaseSource.MANUAL, generatedByAI: input.generatedByAI ?? false, code: playwrightPreview(input), status: input.status ?? TestCaseStatus.ACTIVE } });
    return { test: testCase };
  });

  app.get("/api/tests/:id", { preHandler: authenticate }, async (request) => {
    const { id } = parse(z.object({ id: idSchema }), request.params);
    await testAccess(currentUserId(request), id);
    const testCase = await prisma.testCase.findUnique({ where: { id }, include: { suite: { include: { project: { select: { id: true, name: true, baseUrl: true } } } } } });
    return { test: testCase };
  });

  app.patch("/api/tests/:id", { preHandler: authenticate }, async (request) => {
    const { id } = parse(z.object({ id: idSchema }), request.params);
    const input = parse(testCreationSchema.partial().extend({ source: z.nativeEnum(TestCaseSource).optional(), generatedByAI: z.boolean().optional(), status: z.nativeEnum(TestCaseStatus).optional() }).refine((value) => Object.keys(value).length > 0), request.body);
    await testAccess(currentUserId(request), id, WorkspaceRole.MEMBER);
    const existing = await prisma.testCase.findUniqueOrThrow({ where: { id } });
    const candidate = { name: input.name ?? existing.name, description: input.description ?? existing.description ?? undefined, type: input.type ?? existing.type, steps: input.steps ?? existing.steps };
    const checked = parse(testCreationSchema, candidate);
    const testCase = await prisma.testCase.update({ where: { id }, data: { ...input, steps: checked.steps as Prisma.InputJsonValue, ...(input.name || input.type || input.steps ? { code: playwrightPreview(checked) } : {}) } });
    return { test: testCase };
  });

  app.delete("/api/tests/:id", { preHandler: authenticate }, async (request, reply) => {
    const { id } = parse(z.object({ id: idSchema }), request.params);
    await testAccess(currentUserId(request), id, WorkspaceRole.MEMBER);
    await prisma.testCase.delete({ where: { id } });
    return reply.code(204).send();
  });

  app.post("/api/tests/:id/run", { preHandler: authenticate }, async (request, reply) => {
    const { id } = parse(z.object({ id: idSchema }), request.params);
    const testCase = await testAccess(currentUserId(request), id, WorkspaceRole.MEMBER);
    const run = await prisma.testRun.create({ data: { projectId: testCase.suite.projectId, suiteId: testCase.suiteId, testCaseId: testCase.id, trigger: RunTrigger.MANUAL } });
    emitRunEvent("run.queued", run.id, { testCaseId: id });
    enqueueRun(run.id);
    return reply.code(202).send({ run: runSummary(run) });
  });

  app.post("/api/tests/:id/regenerate", { preHandler: authenticate }, async (request) => {
    const { id } = parse(z.object({ id: idSchema }), request.params);
    const testCase = await testAccess(currentUserId(request), id, WorkspaceRole.MEMBER);
    const project = testCase.suite.project;
    await configuredProvider(project.workspaceId);
    const discovery = await inspectProjectTarget(project.baseUrl);
    const generated = await generateTests(project.workspaceId, project.baseUrl, `Regenerate a safer, more robust version of this existing test: ${testCase.name}. ${testCase.description ?? ""}`, discovery);
    const replacement = generated.tests[0];
    const updated = await prisma.testCase.update({ where: { id }, data: { name: replacement.name, description: replacement.description, type: replacement.type, steps: replacement.steps as Prisma.InputJsonValue, source: TestCaseSource.AI, generatedByAI: true, code: playwrightPreview(replacement) } });
    return { test: updated, provider: generated.provider, model: generated.model };
  });

  app.post("/api/runs", { preHandler: authenticate }, async (request, reply) => {
    const input = parse(z.object({ projectId: idSchema, suiteId: idSchema.optional(), trigger: z.nativeEnum(RunTrigger).optional() }), request.body);
    const project = await projectAccess(currentUserId(request), input.projectId, WorkspaceRole.MEMBER);
    if (input.suiteId) {
      const suite = await suiteAccess(currentUserId(request), input.suiteId, WorkspaceRole.MEMBER);
      if (suite.projectId !== project.id) throw new AppError(400, "SUITE_PROJECT_MISMATCH", "The selected suite does not belong to this project.");
    }
    const run = await prisma.testRun.create({ data: { projectId: project.id, suiteId: input.suiteId, trigger: input.trigger ?? RunTrigger.MANUAL } });
    emitRunEvent("run.queued", run.id, { projectId: project.id, suiteId: input.suiteId });
    enqueueRun(run.id);
    return reply.code(202).send({ run: runSummary(run) });
  });

  app.get("/api/runs", { preHandler: authenticate }, async (request) => {
    const input = parse(z.object({ workspaceId: workspaceIdSchema, projectId: idSchema.optional(), limit: z.coerce.number().int().min(1).max(100).default(30) }), request.query);
    await workspaceMembership(currentUserId(request), input.workspaceId);
    if (input.projectId) await projectAccess(currentUserId(request), input.projectId);
    const runs = await prisma.testRun.findMany({ where: { project: { workspaceId: input.workspaceId }, ...(input.projectId ? { projectId: input.projectId } : {}) }, include: { suite: { select: { id: true, name: true } }, project: { select: { id: true, name: true } } }, orderBy: { createdAt: "desc" }, take: input.limit });
    return { runs };
  });

  app.get("/api/runs/:id", { preHandler: authenticate }, async (request) => {
    const { id } = parse(z.object({ id: idSchema }), request.params);
    await runAccess(currentUserId(request), id);
    const run = await prisma.testRun.findUnique({ where: { id }, include: { suite: { select: { id: true, name: true } }, project: { select: { id: true, name: true } }, results: { include: { testCase: { select: { id: true, name: true, type: true } }, analysis: true }, orderBy: { createdAt: "asc" } } } });
    return { run };
  });

  app.post("/api/runs/:id/cancel", { preHandler: authenticate }, async (request) => {
    const { id } = parse(z.object({ id: idSchema }), request.params);
    const run = await runAccess(currentUserId(request), id, WorkspaceRole.MEMBER);
    if (![TestRunStatus.QUEUED, TestRunStatus.RUNNING].includes(run.status)) throw new AppError(409, "RUN_NOT_CANCELLABLE", "Only queued or running tests can be cancelled.");
    cancelRun(id);
    const updated = await prisma.testRun.update({ where: { id }, data: { status: TestRunStatus.CANCELLED, completedAt: new Date() } });
    emitRunEvent("run.completed", id, { status: TestRunStatus.CANCELLED });
    return { run: updated };
  });

  app.post("/api/runs/:id/retry", { preHandler: authenticate }, async (request, reply) => {
    const { id } = parse(z.object({ id: idSchema }), request.params);
    const run = await runAccess(currentUserId(request), id, WorkspaceRole.MEMBER);
    const retry = await prisma.testRun.create({ data: { projectId: run.projectId, suiteId: run.suiteId ?? undefined, trigger: RunTrigger.RETRY } });
    emitRunEvent("run.queued", retry.id, { retriedFrom: run.id });
    enqueueRun(retry.id);
    return reply.code(202).send({ run: retry });
  });

  app.get("/api/artifacts/*", { preHandler: authenticate }, async (request, reply) => {
    const artifact = decodeURIComponent((request.params as { "*"?: string })["*"] ?? "");
    const destination = path.resolve(process.cwd(), artifact);
    const storageRoot = `${config.artifactsDir}${path.sep}`;
    if (!artifact || !destination.startsWith(storageRoot)) throw new AppError(404, "ARTIFACT_NOT_FOUND", "Artifact not found.");
    const result = await prisma.testResult.findFirst({ where: { OR: [{ screenshots: { has: artifact } }, { video: artifact }, { trace: artifact }] }, select: { runId: true } });
    if (!result) throw new AppError(404, "ARTIFACT_NOT_FOUND", "Artifact not found.");
    await runAccess(currentUserId(request), result.runId);
    try {
      const file = await fs.readFile(destination);
      const extension = path.extname(destination).toLowerCase();
      const contentType = extension === ".png" ? "image/png" : extension === ".webp" ? "image/webp" : extension === ".zip" ? "application/zip" : "application/octet-stream";
      return reply.type(contentType).send(file);
    } catch {
      throw new AppError(404, "ARTIFACT_NOT_FOUND", "Artifact not found.");
    }
  });

  app.get("/api/runs/:id/results", { preHandler: authenticate }, async (request) => {
    const { id } = parse(z.object({ id: idSchema }), request.params);
    await runAccess(currentUserId(request), id);
    const results = await prisma.testResult.findMany({ where: { runId: id }, include: { testCase: { select: { id: true, name: true, type: true } }, analysis: true }, orderBy: { createdAt: "asc" } });
    return { results };
  });

  app.get("/api/runs/:id/events", { preHandler: authenticate }, async (request, reply) => {
    const { id } = parse(z.object({ id: idSchema }), request.params);
    await runAccess(currentUserId(request), id);
    reply.hijack();
    reply.raw.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    reply.raw.write(`event: connected\ndata: ${JSON.stringify({ runId: id })}\n\n`);
    const unsubscribe = subscribeToRun(id, (event) => reply.raw.write(`event: ${event.name}\ndata: ${JSON.stringify(event)}\n\n`));
    const heartbeat = setInterval(() => reply.raw.write(": heartbeat\n\n"), 20_000);
    request.raw.on("close", () => { clearInterval(heartbeat); unsubscribe(); });
  });

  app.post("/api/ai/generate-tests", { preHandler: authenticate, config: { rateLimit: { max: 20, timeWindow: "1 hour" } } }, async (request) => {
    const input = parse(z.object({ projectId: idSchema, suiteId: idSchema, instructions: z.string().trim().min(5).max(6000) }), request.body);
    const project = await projectAccess(currentUserId(request), input.projectId, WorkspaceRole.MEMBER);
    const suite = await suiteAccess(currentUserId(request), input.suiteId, WorkspaceRole.MEMBER);
    if (suite.projectId !== project.id) throw new AppError(400, "SUITE_PROJECT_MISMATCH", "The selected suite does not belong to this project.");
    await configuredProvider(project.workspaceId);
    const discovery = await inspectProjectTarget(project.baseUrl);
    const generated = await generateTests(project.workspaceId, project.baseUrl, input.instructions, discovery);
    const tests = await prisma.$transaction(generated.tests.map((test) => prisma.testCase.create({ data: { suiteId: suite.id, name: test.name, description: test.description, type: test.type, steps: test.steps as Prisma.InputJsonValue, source: TestCaseSource.AI, generatedByAI: true, generatedProvider: generated.provider, generatedModel: generated.model, code: playwrightPreview(test), status: TestCaseStatus.DRAFT } })));
    return { tests, provider: generated.provider, model: generated.model };
  });

  app.post("/api/ai/analyze-result/:resultId", { preHandler: authenticate }, async (request) => {
    const { resultId } = parse(z.object({ resultId: idSchema }), request.params);
    const result = await prisma.testResult.findUnique({ where: { id: resultId }, include: { run: { include: { project: true } }, testCase: true } });
    if (!result) throw new AppError(404, "RESULT_NOT_FOUND", "Test result not found.");
    await requireWorkspaceRole(currentUserId(request), result.run.project.workspaceId, WorkspaceRole.MEMBER);
    if (result.status === "PASSED") throw new AppError(409, "RESULT_NOT_FAILED", "Failure analysis is only available for failed test results.");
    const analysis = await analyzeFailure(result.run.project.workspaceId, { testName: result.testCase.name, error: result.error, stackTrace: result.stackTrace, logs: redact(result.logs), screenshotInformation: result.screenshots });
    const saved = await prisma.failureAnalysis.upsert({ where: { testResultId: result.id }, create: { testResultId: result.id, ...analysis }, update: analysis });
    return { analysis: saved };
  });

  app.get("/api/analytics/overview", { preHandler: authenticate }, async (request) => {
    const { workspaceId } = parse(z.object({ workspaceId: workspaceIdSchema }), request.query);
    await workspaceMembership(currentUserId(request), workspaceId);
    const data = await metrics(workspaceId);
    return { overview: { totalTests: data.totalTests, passingTests: data.passingTests, failingTests: data.failingTests, skippedTests: data.skippedTests, totalRuns: data.totalRuns, successRate: data.successRate, failureRate: data.failureRate, averageDuration: data.averageDuration, flakyTests: data.flakyTests } };
  });

  app.get("/api/analytics/trends", { preHandler: authenticate }, async (request) => {
    const { workspaceId } = parse(z.object({ workspaceId: workspaceIdSchema }), request.query);
    await workspaceMembership(currentUserId(request), workspaceId);
    const data = await metrics(workspaceId);
    const trends = data.runs.slice(0, 12).reverse().map((run) => ({ runId: run.id, at: run.createdAt, passRate: run.totalTests ? Math.round((run.passedTests / run.totalTests) * 1000) / 10 : 0, totalTests: run.totalTests, duration: run.duration ?? 0 }));
    return { trends };
  });

  app.get("/api/analytics/performance", { preHandler: authenticate }, async (request) => {
    const { workspaceId } = parse(z.object({ workspaceId: workspaceIdSchema }), request.query);
    await workspaceMembership(currentUserId(request), workspaceId);
    const data = await metrics(workspaceId);
    const slowest = await prisma.testResult.findMany({ where: { run: { project: { workspaceId } }, duration: { not: null } }, include: { testCase: { select: { id: true, name: true, suite: { select: { id: true, name: true } } } } }, orderBy: { duration: "desc" }, take: 10 });
    return { performance: { averageDuration: data.averageDuration, medianDuration: data.medianDuration, p95Duration: data.p95Duration, slowestTests: slowest.map((result) => ({ testId: result.testCase.id, name: result.testCase.name, suite: result.testCase.suite.name, duration: result.duration })) } };
  });

  app.get("/api/analytics/coverage", { preHandler: authenticate }, async (request) => {
    const { workspaceId } = parse(z.object({ workspaceId: workspaceIdSchema }), request.query);
    await workspaceMembership(currentUserId(request), workspaceId);
    const suites = await prisma.testSuite.findMany({ where: { project: { workspaceId } }, include: { _count: { select: { testCases: { where: { status: TestCaseStatus.ACTIVE } } } } }, orderBy: { name: "asc" } });
    const total = suites.reduce((sum, suite) => sum + suite._count.testCases, 0);
    return { coverage: { totalActiveTests: total, suites: suites.map((suite) => ({ suiteId: suite.id, name: suite.name, type: suite.type, activeTests: suite._count.testCases })) } };
  });

  app.get("/api/settings/profile", { preHandler: authenticate }, async (request) => {
    const user = await prisma.user.findUnique({ where: { id: currentUserId(request) } });
    if (!user) throw new AppError(401, "UNAUTHENTICATED", "Authentication is required.");
    return { user: cleanUser(user) };
  });

  app.patch("/api/settings/profile", { preHandler: authenticate }, async (request) => {
    const input = parse(z.object({ name: z.string().trim().min(2).max(120).optional(), avatar: z.string().url().max(2048).nullable().optional() }).refine((value) => Object.keys(value).length > 0), request.body);
    const user = await prisma.user.update({ where: { id: currentUserId(request) }, data: input });
    return { user: cleanUser(user) };
  });

  app.get("/api/settings/ai-providers", { preHandler: authenticate }, async (request) => {
    const membership = await settingsWorkspace(request);
    const data = await listProviderSettings(membership.workspaceId);
    return { success: true, data };
  });

  app.post("/api/settings/ai-providers", { preHandler: authenticate, config: { rateLimit: { max: 20, timeWindow: "1 hour" } } }, async (request, reply) => {
    const membership = await settingsWorkspace(request);
    await requireWorkspaceRole(currentUserId(request), membership.workspaceId, WorkspaceRole.ADMIN);
    const input = parse(providerConfigSchema, request.body);
    const provider = await saveProviderConfig(membership.workspaceId, input);
    return reply.code(201).send({ success: true, data: { provider } });
  });

  app.patch("/api/settings/ai-providers/:provider", { preHandler: authenticate, config: { rateLimit: { max: 30, timeWindow: "1 hour" } } }, async (request) => {
    const membership = await settingsWorkspace(request);
    await requireWorkspaceRole(currentUserId(request), membership.workspaceId, WorkspaceRole.ADMIN);
    const { provider } = parse(z.object({ provider: providerSchema }), request.params);
    const input = parse(providerConfigSchema.omit({ provider: true }).partial().refine((value) => Object.keys(value).length > 0), request.body);
    const updated = await updateProviderConfig(membership.workspaceId, provider, input);
    return { success: true, data: { provider: updated } };
  });

  app.delete("/api/settings/ai-providers/:provider", { preHandler: authenticate }, async (request, reply) => {
    const membership = await settingsWorkspace(request);
    await requireWorkspaceRole(currentUserId(request), membership.workspaceId, WorkspaceRole.ADMIN);
    const { provider } = parse(z.object({ provider: providerSchema }), request.params);
    await deleteProviderConfig(membership.workspaceId, provider);
    return reply.code(204).send();
  });

  app.post("/api/settings/ai-providers/:provider/test", { preHandler: authenticate, config: { rateLimit: { max: 10, timeWindow: "5 minutes" } } }, async (request) => {
    const membership = await settingsWorkspace(request);
    await requireWorkspaceRole(currentUserId(request), membership.workspaceId, WorkspaceRole.ADMIN);
    const { provider } = parse(z.object({ provider: providerSchema }), request.params);
    const connection = await testProviderConnection(membership.workspaceId, provider);
    return { success: true, data: connection };
  });

  app.get("/api/settings/ai-providers/:provider/models", { preHandler: authenticate, config: { rateLimit: { max: 30, timeWindow: "5 minutes" } } }, async (request) => {
    const membership = await settingsWorkspace(request);
    const { provider } = parse(z.object({ provider: providerSchema }), request.params);
    const models = await getProviderModels(membership.workspaceId, provider);
    return { success: true, data: { models } };
  });

  app.get("/api/settings/ai/default", { preHandler: authenticate }, async (request) => {
    const membership = await settingsWorkspace(request);
    const data = await listProviderSettings(membership.workspaceId);
    return { success: true, data: { defaultProvider: data.defaultProvider, fallbackProvider: data.fallbackProvider, fallbackEnabled: data.fallbackEnabled } };
  });

  app.patch("/api/settings/ai/default", { preHandler: authenticate }, async (request) => {
    const membership = await settingsWorkspace(request);
    await requireWorkspaceRole(currentUserId(request), membership.workspaceId, WorkspaceRole.ADMIN);
    const input = parse(z.object({ defaultProvider: providerSchema.nullable().optional(), fallbackProvider: providerSchema.nullable().optional(), fallbackEnabled: z.boolean().optional() }).refine((value) => Object.keys(value).length > 0), request.body);
    const data = await updateWorkspaceAISelection(membership.workspaceId, input);
    return { success: true, data };
  });
}
