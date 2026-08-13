import type { FastifyReply, FastifyRequest } from "fastify";
import { WorkspaceRole } from "@prisma/client";

import { config } from "./config.js";
import { prisma } from "./db.js";
import { AppError, hashToken, randomToken } from "./security.js";

declare module "fastify" {
  interface FastifyRequest {
    authUserId?: string;
    authSessionId?: string;
  }
}

export async function setSession(reply: FastifyReply, userId: string, remember = true): Promise<void> {
  const maxAge = remember ? 60 * 60 * 24 * 30 : 60 * 60 * 8;
  const token = randomToken();
  await prisma.session.create({ data: { userId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + maxAge * 1000) } });
  reply.setCookie(config.cookieName, token, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: "lax",
    path: "/",
    maxAge,
    signed: true,
  });
}

export async function clearSession(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const signed = request.cookies[config.cookieName];
  if (signed) {
    const unsigned = request.unsignCookie(signed);
    if (unsigned.valid) await prisma.session.updateMany({ where: { tokenHash: hashToken(unsigned.value), revokedAt: null }, data: { revokedAt: new Date() } });
  }
  reply.clearCookie(config.cookieName, { httpOnly: true, secure: config.isProduction, sameSite: "lax", path: "/" });
}

export async function authenticate(request: FastifyRequest): Promise<void> {
  const signed = request.cookies[config.cookieName];
  if (!signed) throw new AppError(401, "UNAUTHENTICATED", "Authentication is required.");
  const unsigned = request.unsignCookie(signed);
  if (!unsigned.valid) throw new AppError(401, "UNAUTHENTICATED", "Your session has expired. Please sign in again.");
  const session = await prisma.session.findFirst({ where: { tokenHash: hashToken(unsigned.value), revokedAt: null, expiresAt: { gt: new Date() } }, select: { id: true, userId: true } });
  if (!session) throw new AppError(401, "UNAUTHENTICATED", "Your session has expired. Please sign in again.");
  request.authUserId = session.userId;
  request.authSessionId = session.id;
  void prisma.session.update({ where: { id: session.id }, data: { lastUsedAt: new Date() } });
}

export function currentUserId(request: FastifyRequest): string {
  if (!request.authUserId) throw new AppError(401, "UNAUTHENTICATED", "Authentication is required.");
  return request.authUserId;
}

export async function workspaceMembership(userId: string, workspaceId: string) {
  const membership = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    include: { workspace: true },
  });
  if (!membership) throw new AppError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
  return membership;
}

const rank: Record<WorkspaceRole, number> = {
  VIEWER: 0,
  MEMBER: 1,
  ADMIN: 2,
  OWNER: 3,
};

export async function requireWorkspaceRole(userId: string, workspaceId: string, minimumRole: WorkspaceRole) {
  const membership = await workspaceMembership(userId, workspaceId);
  if (rank[membership.role] < rank[minimumRole]) throw new AppError(403, "INSUFFICIENT_ROLE", "You do not have permission to perform this action in this workspace.");
  return membership;
}

export async function projectAccess(userId: string, projectId: string, minimumRole: WorkspaceRole = WorkspaceRole.VIEWER) {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new AppError(404, "PROJECT_NOT_FOUND", "Project not found.");
  await requireWorkspaceRole(userId, project.workspaceId, minimumRole);
  return project;
}

export async function suiteAccess(userId: string, suiteId: string, minimumRole: WorkspaceRole = WorkspaceRole.VIEWER) {
  const suite = await prisma.testSuite.findUnique({ where: { id: suiteId }, include: { project: true } });
  if (!suite) throw new AppError(404, "SUITE_NOT_FOUND", "Test suite not found.");
  await requireWorkspaceRole(userId, suite.project.workspaceId, minimumRole);
  return suite;
}

export async function testAccess(userId: string, testId: string, minimumRole: WorkspaceRole = WorkspaceRole.VIEWER) {
  const testCase = await prisma.testCase.findUnique({ where: { id: testId }, include: { suite: { include: { project: true } } } });
  if (!testCase) throw new AppError(404, "TEST_NOT_FOUND", "Test case not found.");
  await requireWorkspaceRole(userId, testCase.suite.project.workspaceId, minimumRole);
  return testCase;
}

export async function runAccess(userId: string, runId: string, minimumRole: WorkspaceRole = WorkspaceRole.VIEWER) {
  const run = await prisma.testRun.findUnique({ where: { id: runId }, include: { project: true } });
  if (!run) throw new AppError(404, "RUN_NOT_FOUND", "Test run not found.");
  await requireWorkspaceRole(userId, run.project.workspaceId, minimumRole);
  return run;
}
