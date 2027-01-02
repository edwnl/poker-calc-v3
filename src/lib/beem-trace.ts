import { randomUUID } from "node:crypto";
import type { Activity } from "./beem.ts";
import { logBeemError } from "./db.ts";

export class Failure extends Error {
  status: number;
  errors: string[];
  constructor(status: number, ...errors: unknown[]) {
    const messages = errors.map((value) =>
      typeof value === "string" ? value : JSON.stringify(value),
    );
    super(messages.join(" "));
    this.status = status;
    this.errors = messages;
  }
}

// Only record selected diagnostics. Never log request bodies, headers, credentials
// or a member list. Unknown exceptions contribute stack frames without messages.
export class BeemTrace {
  id = randomUUID();
  events: Record<string, unknown>[] = [];
  onPhase?: (phase: Activity["phase"], until?: number) => Promise<void>;

  add(event: string, fields: Record<string, unknown> = {}) {
    this.events.push({ at: new Date(), event, ...fields });
  }

  async phase(phase: Activity["phase"], until?: number) {
    this.add(phase, { until });
    await this.onPhase?.(phase, until);
  }

  async fail(error: unknown, traceId: string = this.id) {
    const failure =
      error instanceof Failure
        ? error
        : new Failure(
            503,
            "Could not complete request. Refresh to check status.",
          );
    this.add("error", {
      status: failure.status,
      errors: failure.errors,
      type: error instanceof Error ? error.name : "unknown",
      code:
        error instanceof Error && "code" in error
          ? String(error.code).slice(0, 64)
          : undefined,
      frames:
        error instanceof Error
          ? error.stack
              ?.split("\n")
              .filter((s) => s.trim().startsWith("at "))
              .slice(0, 10)
          : undefined,
    });
    try {
      await logBeemError(traceId, this.events);
    } catch {
      console.error("Beem trace storage failed", traceId, this.events);
    }
    return failure;
  }
}
