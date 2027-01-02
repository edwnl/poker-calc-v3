import { randomUUID } from "node:crypto";
import { type Activity, type FailedPayment, paymentHistory } from "./beem.ts";
import { type GameDoc, gameTraces, logBeemError } from "./db.ts";

// Build the admin view from the same trace persisted by the worker. Never
// return the raw trace (including internal stack frames) to the browser.
export function failedPayment({
  _id,
  createdAt,
  events,
}: Awaited<ReturnType<typeof gameTraces>>[number]): FailedPayment | undefined {
  const last = (event: string) => events.findLast((e) => e.event === event);
  const request = last("requested");
  const claim = last("claim");
  const interrupted = last("interrupted");
  const operation = request?.action ?? last("split")?.action;
  if (
    !request &&
    !claim &&
    !interrupted &&
    operation !== "send" &&
    operation !== "resolve" &&
    operation !== "reopen"
  )
    return;
  const failure = last("error");
  if (!failure) return;
  const stopped = last("stopped");
  const to =
    stopped?.to ??
    last("waiting")?.to ??
    request?.to ??
    (interrupted?.active as Activity | undefined)?.to;
  const payout = Array.isArray(claim?.selected)
    ? claim.selected.find((p) => p.to === to)
    : undefined;
  // An earlier recipient or a recovered 401 must not supply this error's body.
  const start = events.findLastIndex((e) =>
    ["waiting", "posting", "auth", "limit"].includes(String(e.event)),
  );
  const result = events
    .slice(Math.max(0, start))
    .findLast((e) => e.event === "response" || e.event === "network failure");
  const code = result?.code ?? failure.code;
  return {
    action: "failed",
    operation:
      operation === "resolve" || operation === "reopen" ? operation : "send",
    mode:
      request?.mode === "single" || request?.mode === "batch"
        ? request.mode
        : undefined,
    traceId: _id,
    at: createdAt.getTime(),
    to: typeof to === "string" ? to : undefined,
    amount: typeof payout?.amount === "number" ? payout.amount : undefined,
    status: Number(failure.status),
    httpStatus: typeof result?.status === "number" ? result.status : undefined,
    code:
      typeof code === "string" || typeof code === "number"
        ? String(code)
        : undefined,
    response:
      typeof result?.response === "string" ? result.response : undefined,
    error:
      typeof result?.reason === "string"
        ? result.reason
        : Array.isArray(failure.errors)
          ? failure.errors.join(" ")
          : "Request failed",
    phase:
      operation === "resolve" || operation === "reopen"
        ? "Local update"
        : interrupted
          ? "Interrupted"
          : result?.endpoint === "auth"
            ? "Authentication"
            : result?.endpoint === "posting"
              ? "Send"
              : "Before sending",
  };
}

export async function gamePaymentHistory(game: GameDoc) {
  const failures = (await gameTraces(game._id))
    .map(failedPayment)
    .filter((e) => e !== undefined);
  return [...paymentHistory(game.beem), ...failures].sort(
    (a, b) => (b.at ?? 0) - (a.at ?? 0),
  );
}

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
