"use client";

import { Check, Clock3, LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Activity, Progress } from "@/lib/beem";
import { money } from "@/lib/poker";
import { post } from "./beem-dialog";

function activityLabel(active: Activity, serverTime: number) {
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

type Action = "resolve" | "reopen" | "send" | "resend";
type Run = (action: Action, to?: string, receiptId?: string) => void;

function PayoutActions({
  to,
  amount,
  state,
  run,
  busy,
}: {
  to: string;
  amount: number;
  state: Progress;
  run: Run;
  busy: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  const receipts = state.receipts.filter((r) => r.to === to);
  const last = receipts.at(-1);
  const resolved = state.resolved?.includes(to);
  const missing = state.missing.find((m) => m.to === to);
  const active = state.active;
  const current = active?.to === to;
  const queued =
    active && active.queue.indexOf(to) > active.queue.indexOf(active.to);
  const locked = state.status === "review" || state.legacy;
  return (
    <div className="space-y-2 border-t border-line py-2 text-xs">
      {(state.legacy || receipts.length > 0) && (
        <div className="space-y-1 text-win">
          {state.legacy
            ? "Sent · prior game"
            : receipts.map((r) => (
                <div className="flex items-start gap-1.5" key={r.id}>
                  <Check size={14} className="shrink-0" />
                  <span>
                    Sent {money(r.amount)} · ID{" "}
                    <span className="select-all break-all">{r.id}</span>
                  </span>
                </div>
              ))}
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
        <p className="text-muted">Queued</p>
      ) : null}
      {resolved && <p className="font-medium text-win">Resolved locally</p>}
      {!locked && !resolved && missing && (
        <p className="text-warn">
          Map {missing.names.join(", ")} in Admin to request this payout.
        </p>
      )}
      {state.failedTo === to && <ErrorNotice state={state} />}
      {!state.legacy && (
        <fieldset
          disabled={busy || !!active}
          className="min-w-0 disabled:opacity-50"
        >
          {confirm && last && !resolved && !locked ? (
            <div className="space-y-2 rounded-lg bg-soft p-3">
              <p>
                Create another {money(amount)} split for {to}? The previous
                request stays in Beem.
              </p>
              <div className="flex gap-4">
                <button
                  type="button"
                  className="font-semibold text-loss"
                  onClick={() => {
                    setConfirm(false);
                    run("resend", to, last.id);
                  }}
                >
                  Send again
                </button>
                <button type="button" onClick={() => setConfirm(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {!resolved && !missing && !locked && (
                <button
                  type="button"
                  className="rounded-lg bg-soft px-3 py-2 font-medium hover:underline"
                  onClick={() => (last ? setConfirm(true) : run("send", to))}
                >
                  {last ? "Request again" : "Request payout"}
                </button>
              )}
              <button
                type="button"
                className="ml-auto py-2 font-medium text-muted hover:text-fg"
                title="Local only. This never changes Beem."
                onClick={() => run(resolved ? "reopen" : "resolve", to)}
              >
                {resolved ? "Mark unresolved" : "Mark resolved"}
              </button>
            </div>
          )}
        </fieldset>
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
    if (state?.status !== "sending") return;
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
  }, [state?.status, load]);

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
  return {
    button: ((state.status === "ready" && pending.length > 0) || !!active) && (
      <button
        type="button"
        className="btn btn-primary h-9 px-3"
        onClick={() => run("send")}
        disabled={busy || blocked || !!active}
        title={
          blocked
            ? "Map missing players first"
            : "Request all outstanding payouts"
        }
      >
        Request via Beem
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
                          : "Sent or resolved"}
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
    payout: (to: string, amount: number) => (
      <PayoutActions
        key={to}
        to={to}
        amount={amount}
        state={state}
        busy={busy}
        run={run}
      />
    ),
  };
}
