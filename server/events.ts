import { EventEmitter } from "node:events";

export type RunEventName = "run.queued" | "run.started" | "test.started" | "test.passed" | "test.failed" | "test.skipped" | "run.completed" | "run.failed";
export type RunEvent = { name: RunEventName; runId: string; payload: Record<string, unknown>; at: string };

const emitter = new EventEmitter();
emitter.setMaxListeners(1000);

export function emitRunEvent(name: RunEventName, runId: string, payload: Record<string, unknown> = {}): void {
  emitter.emit(`run:${runId}`, { name, runId, payload, at: new Date().toISOString() } satisfies RunEvent);
}

export function subscribeToRun(runId: string, listener: (event: RunEvent) => void): () => void {
  const channel = `run:${runId}`;
  emitter.on(channel, listener);
  return () => emitter.off(channel, listener);
}
