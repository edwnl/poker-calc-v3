import { createHash } from "node:crypto";
import type { Activity, Batch, Directory, Member, Progress } from "./beem.ts";
import { beem, Failure } from "./beem-server.ts";
import { BeemTrace } from "./beem-trace.ts";
import {
  backupStatus,
  directory,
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
  if (body.action !== "refresh") {
    const handle =
      typeof body.handle === "string"
        ? body.handle.trim().replace(/^@/, "").toLowerCase()
        : "";
    const member = rows.find((row) => row.handle.toLowerCase() === handle);
    if (!member) throw new Failure(404, "not part of the GG group");
    if (body.action !== "map")
      return {
        handle: member.handle,
        user_id: member.user_id,
        member_id: member.member_id,
      };
    if (body.revision !== current.revision || body.user_id !== member.user_id)
      throw new Failure(409, changed);
    const name = body.name;
    if (typeof name !== "string" || (name && !current.names.includes(name)))
      throw new Failure(422, "Choose a website player.");
    if (
      name &&
      rows.some((row) => row !== member && nameKey(row.name) === nameKey(name))
    )
      throw new Failure(
        409,
        "That player is already mapped. Clear the previous mapping first.",
      );
    member.name = name;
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
  const { settlement: previous, updatedAt, ...state } = batch;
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
  if (edited && batch.status !== "sending") {
    state.status = "review";
    state.error = "Settlement changed. Check prior requests in GG.";
    delete state.active;
  }
  return {
    ...state,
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
        receipts: prior.receipts,
        updatedAt: prior.updatedAt,
      });
      await trace.fail(new Failure(502, error), traceId);
    }
  }
  const { rows, revision } = await savedDirectory();
  const progress = () => progressFor(game, rows, revision);
  const state = progress();
  if (body.action === "status") return state;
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
  const resolved = new Set(batch.resolved);
  if (body.action === "resolve" || body.action === "reopen") {
    if (!one) throw new Failure(422, "Unknown payout.");
    if (body.action === "resolve") resolved.add(one.to);
    else resolved.delete(one.to);
    const remaining = plan.expenses.some(
      (e) => !resolved.has(e.to) && !batch.receipts.some((r) => r.to === e.to),
    );
    if (
      !(await updateBatch(
        game,
        {
          ...batch,
          status:
            state.status === "review" ? "review" : remaining ? "ready" : "sent",
          resolved: [...resolved],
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
  let queue: string[];
  if (body.action === "send" && body.to === undefined)
    queue = state.outstanding;
  else if (one && !resolved.has(one.to)) {
    const last = batch.receipts.findLast((r) => r.to === one.to);
    if (
      last
        ? body.action !== "resend" || body.receiptId !== last.id
        : body.action !== "send"
    )
      throw new Failure(
        409,
        "Confirm the latest receipt before requesting again.",
      );
    queue = [one.to];
  } else throw new Failure(422, "Choose an unresolved payout.");
  if (!queue.length) throw new Failure(409, "No outstanding payouts.");
  if (state.missing.some((row) => queue.includes(row.to)))
    throw new Failure(422, "Map the missing players first.");
  const selected = plan.expenses.filter((e) => queue.includes(e.to));
  trace.add("claim", {
    gameId: game._id,
    gameNumber: game.number,
    revision,
    action: body.action,
    prior: batch.receipts,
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
  schedule(() => deliver(game, rows, revision, selected, active, trace));
  return progress();
}

async function deliver(
  game: GameDoc,
  rows: Directory["rows"],
  revisionForRun: number,
  selected: ReturnType<typeof planGame>["expenses"],
  initial: Activity,
  trace: BeemTrace,
) {
  const batch = game.beem;
  if (!batch) return;
  const receipts = [...batch.receipts];
  const { settlement, resolved } = batch;
  const queue = initial.queue;
  let active = initial;
  let confirmed = false;
  const persist = async (next: Batch, transient = false) => {
    if (!(await updateBatch(game, next, false, transient)))
      throw new Failure(409, changed);
  };
  trace.onPhase = async (phase, until) => {
    if (phase === "posting") await verifyCurrent();
    active = { to: active.to, queue, phase, ...(until ? { until } : {}) };
    await persist(
      { ...batch, receipts: [...receipts], active, updatedAt: Date.now() },
      true,
    );
  };
  async function verifyCurrent() {
    const current = await getGame(game._id);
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
      if (backupStatus() === "failing")
        throw new Failure(503, "Waiting for cloud backup. Retry when healthy.");
      if (index === 0) {
        const live = planGame(game, reconcile(rows, await beem.members(trace)));
        const actual = queue.map((name) =>
          live.expenses.find((e) => e.to === name),
        );
        if (JSON.stringify(actual) !== JSON.stringify(selected))
          throw new Failure(
            422,
            "GG membership changed. Refresh the directory.",
          );
      }
      const message = `Poker bot #${game.number} ${game.title} (${formatDate(game.createdAt)}) - ${formatTime(new Date())} Sydney`;
      const receipt = await beem.split({ ...expense, message }, trace);
      confirmed = true;
      trace.add("receipt", { to, ...receipt });
      receipts.push({ to, ...receipt });
      const finished = index === selected.length - 1;
      if (!finished) active = waiting(queue, queue[index + 1]);
      const remaining = planGame(game, rows).expenses.some(
        (e) =>
          !resolved?.includes(e.to) && !receipts.some((r) => r.to === e.to),
      );
      await persist({
        status: finished ? (remaining ? "ready" : "sent") : "sending",
        settlement,
        resolved,
        receipts: [...receipts],
        updatedAt: Date.now(),
        ...(!finished ? { active, traceId: trace.id } : {}),
      });
    }
  } catch (error) {
    trace.add("stopped", { to: active.to, phase: active.phase, confirmed });
    const failure = await trace.fail(error);
    const safe =
      !confirmed &&
      [422, 429, 503].includes(failure.status) &&
      error instanceof Failure;
    try {
      await persist({
        status: safe ? "ready" : "review",
        settlement:
          receipts.length || resolved?.length ? settlement : undefined,
        resolved,
        receipts,
        failedTo: active.to,
        traceId: trace.id,
        error: safe
          ? failure.message
          : "Unconfirmed expense. Check GG before settling manually.",
      });
    } catch (storageError) {
      await trace.fail(storageError);
    }
  }
}
