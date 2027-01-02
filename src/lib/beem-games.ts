import { createHash } from "node:crypto";
import type { Activity, Batch, Directory, Member, Progress } from "./beem.ts";
import { paymentHistory } from "./beem.ts";
import { beem, Failure } from "./beem-server.ts";
import { BeemTrace } from "./beem-trace.ts";
import {
  backupStatus,
  directory,
  displayNumber,
  formatDate,
  formatTime,
  type GameDoc,
  getGame,
  savedDirectory,
  storeDirectory,
  updateBatch,
} from "./db.ts";
import { mergePlayers, nameKey, requests } from "./poker.ts";

const changed = "Details changed. Refresh and check again.";
export function reconcile(rows: Directory["rows"], people: Member[]) {
  return people.map((member) => ({
    ...member,
    name: rows.find((row) => row.user_id === member.user_id)?.name ?? "",
  }));
}

export async function manageMembers(
  body: Record<string, unknown>,
  trace?: BeemTrace,
) {
  const current = await directory();
  if (body.action === "saved") return current;
  const people = await beem.members(trace);
  const rows = reconcile(current.rows, people);
  const byHandle = new Map(rows.map((row) => [row.handle.toLowerCase(), row]));
  function lookup(handle: unknown) {
    const key =
      typeof handle === "string"
        ? handle.trim().replace(/^@/, "").toLowerCase()
        : "";
    const member = byHandle.get(key);
    if (!member) throw new Failure(404, "not part of the GG group");
    return member;
  }
  if (body.action === "map") {
    if (body.revision !== current.revision) throw new Failure(409, changed);
    const edits = body.changes === undefined ? [body] : body.changes;
    if (!Array.isArray(edits) || !edits.length || edits.length > rows.length)
      throw new Failure(422, "Invalid mapping changes.");
    const seen = new Set<string>();
    const names = new Map(current.names.map((name) => [nameKey(name), name]));
    for (const edit of edits) {
      const member = lookup(edit?.handle);
      if (edit.user_id !== member.user_id || seen.has(member.user_id))
        throw new Failure(409, changed);
      seen.add(member.user_id);
      const name = typeof edit.name === "string" ? edit.name.trim() : undefined;
      const player = name ? names.get(nameKey(name)) : name;
      if (player === undefined)
        throw new Failure(
          422,
          `Choose a website player for @${member.handle}.`,
        );
      member.name = player;
    }
    // Check the final assignments so two players can swap in a single save.
    const assigned = new Set<string>();
    for (const { name } of rows) {
      if (!name) continue;
      if (assigned.has(nameKey(name)))
        throw new Failure(409, `${name} is mapped to more than one GG member.`);
      assigned.add(nameKey(name));
    }
  } else if (body.action !== "refresh") {
    const { handle, user_id, member_id } = lookup(body.handle);
    return { handle, user_id, member_id };
  }
  if (!(await storeDirectory({ revision: current.revision, rows })))
    throw new Failure(409, changed);
  return { ...current, rows, revision: current.revision + 1 };
}

function planGame(game: GameDoc, rows: Directory["rows"]) {
  const groups = requests(mergePlayers(game.players));
  const expenses = groups.map(({ to, total, transfers }) => {
    const missing: string[] = [];
    function resolve(name: string) {
      const row = rows.find((row) => nameKey(row.name) === nameKey(name));
      if (!row) missing.push(name);
      return row?.member_id ?? "";
    }
    return {
      to,
      missing,
      amount: total,
      payee_member_id: resolve(to),
      payer_members: transfers.map(({ from, amount }) => ({
        payer_member_id: resolve(from),
        amount,
      })),
    };
  });
  const settlement = JSON.stringify(groups);
  const version = createHash("sha256")
    .update(
      JSON.stringify([
        game.groupId,
        game.number,
        game.title,
        game.createdAt,
        settlement,
        game.beem,
      ]),
    )
    .digest("hex");
  return { expenses, settlement, version };
}

function progressFor(
  game: GameDoc,
  rows: Directory["rows"],
  revision: number,
): Progress {
  const batch = game.beem ?? { status: "sent", receipts: [] };
  const { expenses, version, settlement } = planGame(game, rows);
  const { settlement: previous, updatedAt, history, ...state } = batch;
  const legacy = batch.status === "sent" && !batch.receipts.length && !previous;
  const outstanding = expenses
    .filter(
      ({ to }) =>
        !legacy &&
        !batch.receipts.some((r) => r.to === to) &&
        !batch.resolved?.includes(to),
    )
    .map((e) => e.to);
  const missing = expenses
    .filter((e) => e.missing.length)
    .map((e) => ({ to: e.to, names: e.missing }));
  const edited = previous && previous !== settlement;
  // Older games may still have a payout error after manual resolution.
  if (state.failedTo && !outstanding.includes(state.failedTo)) {
    delete state.error;
    delete state.failedTo;
    delete state.traceId;
  }
  if (edited && batch.status !== "sending") {
    state.status = "review";
    state.error = "Settlement changed. Check prior requests in GG.";
    delete state.active;
  }
  return {
    ...state,
    historyCount: history?.length ?? batch.receipts.length,
    legacy,
    outstanding,
    missing,
    total: expenses.length,
    version,
    revision,
    serverTime: Date.now(),
  };
}

const delayMs = 6000;
function waiting(queue: string[], to: string): Activity {
  return { phase: "delay", to, queue, until: Date.now() + delayMs };
}

function stopped(batch: Batch): Batch {
  const { active, traceId, ...rest } = batch;
  return {
    ...rest,
    status: "ready",
    settlement:
      batch.receipts.length || batch.resolved?.length
        ? batch.settlement
        : undefined,
  };
}

async function cancelRun(
  game: GameDoc,
  runId: unknown,
  rows: Directory["rows"],
) {
  // A phase or receipt can advance during the click. Only follow the same run.
  for (let attempt = 0; attempt < 5; attempt++) {
    const batch = game.beem;
    const active = batch?.active;
    if (
      !runId ||
      batch?.status !== "sending" ||
      batch.traceId !== runId ||
      !active
    )
      throw new Failure(409, "This send is no longer active.");
    if (active.stopping) return;
    const posting = active.phase === "posting";
    const remaining = active.queue.slice(
      active.queue.indexOf(active.to) + Number(posting),
    );
    if (!remaining.length)
      throw new Failure(409, "The last request is already being sent.");
    const at = Date.now();
    const cancelled = planGame(game, rows)
      .expenses.filter(({ to }) => remaining.includes(to))
      .map(({ to, amount }) => ({
        action: "cancelled" as const,
        to,
        amount,
        at,
      }));
    const next = posting
      ? { ...batch, active: { ...active, stopping: true } }
      : stopped(batch);
    next.history = [...paymentHistory(batch), ...cancelled];
    if (await updateBatch(game, next)) return;
    const current = await getGame(game._id);
    if (!current || current.deletedAt) break;
    game.beem = current.beem;
  }
  throw new Failure(409, changed);
}

export async function gameRequest(
  body: Record<string, unknown>,
  schedule: (task: () => Promise<void>) => void,
  trace = new BeemTrace(),
) {
  const game =
    typeof body.gameId === "string" ? await getGame(body.gameId) : null;
  if (!game || game.deletedAt) throw new Failure(404, "Game unavailable.");
  const prior = game.beem;
  if (
    body.action === "send" ||
    body.action === "resolve" ||
    body.action === "reopen"
  )
    trace.add("requested", {
      gameId: game._id,
      action: body.action,
      to: game.players.find((p) => p.name === body.to)?.name,
      mode: body.to === undefined ? "batch" : "single",
    });
  if (
    prior?.status === "sending" &&
    Date.now() - Math.max(prior.updatedAt ?? 0, prior.active?.until ?? 0) >
      300000
  ) {
    const { active, ...rest } = prior;
    const error = "Progress stopped. Check GG before settling manually.";
    const traceId = prior.traceId ?? trace.id;
    if (
      await updateBatch(game, {
        ...rest,
        status: "review",
        traceId,
        error,
        failedTo: active?.to,
      })
    ) {
      trace.add("interrupted", {
        gameId: game._id,
        active,
        receipts: prior.receipts.map(({ to, amount }) => ({ to, amount })),
        updatedAt: prior.updatedAt,
      });
      await trace.fail(new Failure(502, error), traceId);
    }
  }
  const { rows, revision } = await savedDirectory();
  const progress = () => progressFor(game, rows, revision);
  const state = progress();
  if (body.action === "status") return state;
  if (body.action === "cancel") {
    await cancelRun(game, body.runId, rows);
    return progress();
  }
  const batch = game.beem;
  if (
    !batch ||
    state.legacy ||
    state.status === "sending" ||
    body.version !== state.version ||
    body.revision !== revision
  )
    throw new Failure(409, changed);
  const plan = planGame(game, rows);
  const one = plan.expenses.find((e) => e.to === body.to);
  const resolved = new Set([
    ...(batch.resolved ?? []),
    ...batch.receipts.map((r) => r.to),
  ]);
  const history = paymentHistory(batch);
  if (body.action === "resolve" || body.action === "reopen") {
    if (!one) throw new Failure(422, "Unknown payout.");
    const last = batch.receipts.findLast((r) => r.to === one.to);
    if ((body.action === "resolve") === resolved.has(one.to))
      throw new Failure(409, changed);
    if (last && body.receiptId !== last.id)
      throw new Failure(409, "Confirm removal of the latest receipt.");
    if (body.action === "resolve") resolved.add(one.to);
    else resolved.delete(one.to);
    const remaining = plan.expenses.some((e) => !resolved.has(e.to));
    const next = { ...batch };
    if (batch.failedTo === one.to) {
      delete next.failedTo;
      delete next.error;
      delete next.traceId;
    }
    if (
      !(await updateBatch(
        game,
        {
          ...next,
          status:
            state.status === "review" ? "review" : remaining ? "ready" : "sent",
          resolved: [...resolved],
          receipts: batch.receipts.filter((r) => r.to !== one.to),
          history: [
            ...history,
            {
              action: body.action === "resolve" ? "resolved" : "reopened",
              to: one.to,
              amount: one.amount,
              at: Date.now(),
            },
          ],
          settlement: batch.settlement ?? plan.settlement,
        },
        true,
      ))
    )
      throw new Failure(409, changed);
    return progress();
  }

  if (state.status === "review")
    throw new Failure(409, "Check the unconfirmed request in GG.");
  if (body.action !== "send") throw new Failure(422, "Unknown payout action.");
  const queue = state.outstanding.filter(
    (to) => body.to === undefined || body.to === to,
  );
  if (!queue.length) throw new Failure(409, "No outstanding payouts.");
  if (state.missing.some((row) => queue.includes(row.to)))
    throw new Failure(422, "Map the missing players first.");
  const selected = plan.expenses.filter((e) => queue.includes(e.to));
  const gameNumber = await displayNumber(game);
  trace.add("claim", {
    gameId: game._id,
    gameNumber,
    revision,
    action: body.action,
    prior: batch.receipts.map(({ to, amount }) => ({ to, amount })),
    selected: selected.map(({ to, amount, payer_members }) => ({
      to,
      amount,
      payers: payer_members.length,
    })),
  });
  const active = waiting(queue, queue[0]);
  if (
    !(await updateBatch(
      game,
      {
        status: "sending",
        receipts: batch.receipts,
        history,
        resolved: [...resolved],
        settlement: plan.settlement,
        active,
        updatedAt: Date.now(),
        traceId: trace.id,
      },
      true,
    ))
  )
    throw new Failure(409, changed);
  schedule(() =>
    deliver(
      game,
      gameNumber,
      rows,
      revision,
      selected,
      active,
      trace,
      body.to === undefined ? "batch" : "single",
    ),
  );
  return progress();
}

async function deliver(
  game: GameDoc,
  gameNumber: number,
  rows: Directory["rows"],
  revisionForRun: number,
  selected: ReturnType<typeof planGame>["expenses"],
  initial: Activity,
  trace: BeemTrace,
  mode: "batch" | "single",
) {
  const batch = game.beem;
  if (!batch) return;
  const receipts = [...batch.receipts];
  const { settlement } = batch;
  const resolved = new Set(batch.resolved);
  const history = [...paymentHistory(batch)];
  const queue = initial.queue;
  let active = initial;
  let confirmed = false;
  const cancellation = new Error("Send cancelled");
  const persist = async (next: Batch, transient = false) => {
    if (await updateBatch(game, next, false, transient)) return;
    const current = await getGame(game._id);
    const latest = current?.beem;
    if (latest?.traceId !== trace.id) throw cancellation;
    if (!current || !latest.active?.stopping) throw new Failure(409, changed);
    // Cancellation raced the in-flight POST. Save its outcome, but never
    // start another phase (including a retry) or overwrite the cancellation log.
    const final = next.status === "sending" ? stopped(next) : next;
    final.history = [
      ...paymentHistory(latest),
      ...paymentHistory(next).slice(paymentHistory(game.beem).length),
    ];
    if (transient) {
      const { to, amount } =
        selected[latest.active.queue.indexOf(latest.active.to)];
      final.history.push({ action: "cancelled", to, amount, at: Date.now() });
    }
    if (!(await updateBatch(current, final))) throw new Failure(409, changed);
    throw cancellation;
  };
  trace.onPhase = async (phase, until) => {
    if (phase === "posting") await verifyCurrent();
    active = { to: active.to, queue, phase, ...(until ? { until } : {}) };
    await persist(
      {
        ...batch,
        receipts: [...receipts],
        history: [...history],
        resolved: [...resolved],
        active,
        updatedAt: Date.now(),
      },
      true,
    );
  };
  async function verifyCurrent() {
    const current = await getGame(game._id);
    if (current?.beem?.traceId !== trace.id) throw cancellation;
    if (
      !current ||
      current.deletedAt ||
      planGame(current, rows).settlement !== settlement ||
      (await savedDirectory()).revision !== revisionForRun
    )
      throw new Failure(
        422,
        "Game or mappings changed. Review before continuing.",
      );
  }
  try {
    for (const [index, { to, missing, ...expense }] of selected.entries()) {
      confirmed = false;
      trace.add("waiting", { to, until: active.until });
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(0, (active.until ?? 0) - Date.now())),
      );
      await verifyCurrent();
      if (backupStatus() === "failing")
        throw new Failure(503, "Waiting for cloud backup. Retry when healthy.");
      const message = `Poker bot #${gameNumber} ${game.title} (${formatDate(game.createdAt)}) - ${formatTime(new Date())} Sydney`;
      const receipt = await beem.split({ ...expense, message }, trace);
      confirmed = true;
      trace.add("receipt", { to, amount: receipt.amount });
      receipts.push({ to, ...receipt });
      resolved.add(to);
      history.push({
        action: "sent",
        mode,
        to,
        amount: receipt.amount,
        at: Date.now(),
      });
      const finished = index === selected.length - 1;
      if (!finished) active = waiting(queue, queue[index + 1]);
      const remaining = planGame(game, rows).expenses.some(
        (e) => !resolved.has(e.to),
      );
      await persist({
        status: finished ? (remaining ? "ready" : "sent") : "sending",
        settlement,
        resolved: [...resolved],
        history: [...history],
        receipts: [...receipts],
        updatedAt: Date.now(),
        ...(!finished ? { active, traceId: trace.id } : {}),
      });
    }
  } catch (error) {
    if (error === cancellation) return;
    trace.add("stopped", { to: active.to, phase: active.phase, confirmed });
    const failure = await trace.fail(error);
    const safe =
      !confirmed &&
      [400, 422, 429, 503].includes(failure.status) &&
      error instanceof Failure;
    try {
      await persist({
        status: safe ? "ready" : "review",
        settlement: receipts.length || resolved.size ? settlement : undefined,
        resolved: [...resolved],
        history,
        receipts,
        failedTo: active.to,
        traceId: trace.id,
        error: safe
          ? failure.message
          : "Unconfirmed expense. Check GG before settling manually.",
      });
    } catch (storageError) {
      if (storageError === cancellation) return;
      await trace.fail(storageError);
    }
  }
}
