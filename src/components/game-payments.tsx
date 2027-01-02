"use client";

import { Check, Clock3, LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Activity, Progress } from "@/lib/beem";
import { count, money } from "@/lib/poker";
import { post } from "./beem-dialog";
import { Dialog } from "./dialog";

function activityLabel(active: Activity, serverTime: number) {
  if (active.stopping) return "Finishing current request · remaining cancelled";
  const seconds = Math.max(
    0,
    Math.ceil(((active.until ?? 0) - serverTime) / 1000),
  );
  switch (active.phase) {
    case "limit":
      return `API limit · waiting ${seconds}s`;
    case "delay":
      return `Safety delay · sending in ${seconds}s`;
    case "checking":
      return "Checking GG membership";
    case "auth":
      return "Refreshing Beem access";
    case "posting":
      return "Sending request to Beem";
  }
}

function cancelLabel(active: Activity) {
  return active.queue.length === 1 ? "Cancel request" : "Cancel remaining";
}

type Action = "cancel" | "resolve" | "reopen" | "send";
type Run = (action: Action, to?: string, receiptId?: string) => void;

function PayoutActions({
  to,
  state,
  run,
  busy,
}: {
  to: string;
  state: Progress;
  run: Run;
  busy: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  const last = state.receipts.findLast((r) => r.to === to);
  const resolved = !!last || state.resolved?.includes(to);
  const missing = state.missing.find((m) => m.to === to);
  const active = state.active;
  const current = active?.to === to;
  const queued =
    active && active.queue.indexOf(to) > active.queue.indexOf(active.to);
  const link =
    "py-2 font-medium text-muted enabled:hover:text-fg enabled:hover:underline disabled:opacity-50";
  const locked = state.status === "review" || state.legacy;
  return (
    <div className="space-y-2 border-t border-line py-2 text-xs">
      {(state.legacy || resolved) && (
        <div className="flex items-center gap-1.5 font-medium text-win">
          <Check size={14} className="shrink-0" />
          <span className="truncate">
            {state.legacy
              ? "Sent · prior game"
              : last
                ? "Resolved - Beem Request Sent"
                : "Resolved - Manual"}
          </span>
          {last && (
            <span className="shrink-0" title={last.id}>
              ({last.id.slice(0, 6)}
              {last.id.length > 6 && ".."})
            </span>
          )}
        </div>
      )}
      {current && active ? (
        <p className="flex items-center gap-1.5 font-medium">
          {active.until ? (
            <Clock3 size={14} />
          ) : (
            <LoaderCircle className="animate-spin" size={14} />
          )}
          {activityLabel(active, state.serverTime)}
        </p>
      ) : queued ? (
        <p className="text-muted">{active.stopping ? "Cancelled" : "Queued"}</p>
      ) : null}
      {!locked && !resolved && missing && (
        <p className="text-warn">
          Map {missing.names.join(", ")} in Admin to request this payout.
        </p>
      )}
      {!resolved && state.failedTo === to && <ErrorNotice state={state} />}
      {!state.legacy && (
        <fieldset
          disabled={busy}
          className="flex min-w-0 flex-wrap items-center justify-between gap-2 disabled:opacity-50"
        >
          {!resolved && !missing && !locked && (
            <button
              type="button"
              className={link}
              disabled={!!active && (!current || active.phase === "posting")}
              onClick={() => (active ? run("cancel") : run("send", to))}
            >
              {current && active.phase !== "posting"
                ? cancelLabel(active)
                : "Request via Beem"}
            </button>
          )}
          <button
            type="button"
            disabled={!!active}
            className={`ml-auto ${link}`}
            onClick={() => {
              if (last) setConfirm(true);
              else run(resolved ? "reopen" : "resolve", to);
            }}
          >
            {resolved ? "Mark unresolved" : "Mark resolved"}
          </button>
        </fieldset>
      )}
      {confirm && last && (
        <Dialog
          title="Mark unresolved?"
          size="sm:max-w-md"
          onClose={() => setConfirm(false)}
        >
          <div className="space-y-4 text-sm">
            <p>
              The last split for {to} ({money(last.amount)}) was sent with ID{" "}
              <span className="select-all break-all font-medium">
                {last.id}
              </span>
              .
            </p>
            <p>
              Remove this ID from the payout and allow another request? The
              split stays in Beem. Sending again creates a separate expense.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className="btn"
                onClick={() => setConfirm(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !!active}
                onClick={() => {
                  setConfirm(false);
                  run("reopen", to, last.id);
                }}
              >
                Remove ID and reopen
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function ErrorNotice({ state }: { state: Progress }) {
  return (
    <div role="alert" className="break-words text-xs text-loss">
      {state.error}
      {state.traceId && (
        <p className="mt-1 select-all break-all">Trace ID {state.traceId}</p>
      )}
    </div>
  );
}

export function useGamePayments(gameId?: string) {
  const [state, setState] = useState<Progress>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!gameId) return;
    const id = ++seq.current;
    try {
      const result = await post<Progress>("split", {
        gameId,
        action: "status",
      });
      if (id === seq.current) setState(result);
    } catch (e) {
      if (id === seq.current)
        setError(e instanceof Error ? e.message : "Could not check payments.");
    }
  }, [gameId]);

  useEffect(() => {
    setState(undefined);
    setError("");
    void load();
    return () => {
      seq.current++;
    };
  }, [load]);

  useEffect(() => {
    if (busy || state?.status !== "sending") return;
    let stopped = false;
    let timer = setTimeout(poll, 600);
    async function poll() {
      await load();
      if (!stopped) timer = setTimeout(poll, 600);
    }
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [state?.status, load, busy]);

  const run: Run = async (action, to, receiptId) => {
    if (!gameId || !state || busy) return;
    seq.current++;
    setBusy(true);
    setError("");
    try {
      setState(
        await post<Progress>("split", {
          gameId,
          action,
          to,
          receiptId,
          runId: action === "cancel" ? state.traceId : undefined,
          version: state.version,
          revision: state.revision,
        }),
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not update this payout.",
      );
      await load();
    } finally {
      setBusy(false);
    }
  };
  if (!gameId) return {};
  if (!state)
    return {
      progress: (
        <p className="mb-3 text-xs text-muted">
          {error || "Checking payouts..."}
        </p>
      ),
    };
  const pending = state.outstanding;
  const active = state.active;
  const blocked = state.missing.some((m) => pending.includes(m.to));
  const done = state.total - pending.length;
  const finished = active ? active.queue.indexOf(active.to) : done;
  const total = active ? active.queue.length : state.total;
  const finishing =
    active?.stopping || (active?.phase === "posting" && finished + 1 === total);
  return {
    historyKey: `${state.historyCount}-${state.error ? state.traceId : ""}-${error}`,
    button: ((state.status === "ready" && pending.length > 0) || !!active) && (
      <button
        type="button"
        className="btn btn-primary h-9 px-3"
        onClick={() => run(active ? "cancel" : "send")}
        disabled={busy || (active ? finishing : blocked)}
        title={
          active
            ? "Requests already sent to Beem cannot be recalled"
            : blocked
              ? "Map missing players first"
              : "Request all unresolved payouts via Beem"
        }
      >
        {active
          ? finishing
            ? "Finishing send…"
            : cancelLabel(active)
          : `Request ${count(pending.length, "payout")} via Beem`}
      </button>
    ),
    progress: (
      <div className="mb-3 space-y-2 text-xs">
        {total > 0 && (
          <>
            <div
              className="flex items-center justify-between gap-2"
              role="status"
            >
              <span className="truncate">
                {active
                  ? `${active.to} · ${activityLabel(active, state.serverTime)}`
                  : busy
                    ? "Updating payouts..."
                    : state.legacy
                      ? "Prior game · requests locked"
                      : state.status === "review"
                        ? "Needs review"
                        : blocked
                          ? "Missing player mappings"
                          : "Resolved"}
              </span>
              <span className="shrink-0 tabular-nums">
                {finished} / {total}
              </span>
            </div>
            <progress
              aria-label="Payout progress"
              value={finished}
              max={total}
              className="block h-1.5 w-full overflow-hidden rounded-full accent-win [&::-webkit-progress-bar]:bg-soft [&::-webkit-progress-value]:bg-win"
            />
          </>
        )}
        {error && (
          <p className="break-words text-loss" role="alert">
            {error}
          </p>
        )}
        {state.error && !state.failedTo && <ErrorNotice state={state} />}
      </div>
    ),
    payout: (to: string) => (
      <PayoutActions key={to} to={to} state={state} busy={busy} run={run} />
    ),
  };
}
