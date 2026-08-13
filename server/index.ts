import { TestRunStatus } from "@prisma/client";

import { buildApp } from "./app.js";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { enqueueRun } from "./runner.js";

async function recoverRuns(): Promise<void> {
  await prisma.testRun.updateMany({
    where: { status: TestRunStatus.RUNNING },
    data: { status: TestRunStatus.FAILED, completedAt: new Date(), errorMessage: "Run interrupted by a server restart." },
  });
  const queued = await prisma.testRun.findMany({ where: { status: TestRunStatus.QUEUED }, select: { id: true } });
  for (const run of queued) enqueueRun(run.id);
}

await recoverRuns();
const app = await buildApp();

const close = async () => {
  await app.close();
  process.exit(0);
};

process.once("SIGINT", () => { void close(); });
process.once("SIGTERM", () => { void close(); });

const address = await app.listen({ port: config.PORT, host: "127.0.0.1" });
console.log(`AutoQA API listening on ${address}`);
