import { createHash } from "node:crypto";
import type { Directory, Member, Progress } from "./beem.ts";
import { beem, Failure } from "./beem-server.ts";
import {
  backupStatus,
  directory,
  formatDate,
  formatTime,
  type GameDoc,
  getGame,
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

export async function manageMembers(body: Record<string, unknown>) {
  const current = await directory();
  if (body.action === "saved") return current;
  const people = await beem.members();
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

export function planGame(game: GameDoc, rows: Directory["rows"]) {
  const groups = requests(mergePlayers(game.players));
  const missing = new Set<string>();
  function resolve(name: string) {
    const row = rows.find((row) => nameKey(row.name) === nameKey(name));
    if (!row) missing.add(name);
    return row?.member_id ?? "";
  }
  const expenses = groups.map(({ to, total, transfers }) => ({
    to,
    amount: total,
    payee_member_id: resolve(to),
    payer_members: transfers.map(({ from, amount }) => ({
      payer_member_id: resolve(from),
      amount,
    })),
  }));
  const settlement = JSON.stringify(groups);
  const version = createHash("sha256")
    .update(
      JSON.stringify([
        game.groupId,
        game.number,
        game.title,
        game.createdAt,
        settlement,
      ]),
    )
    .digest("hex");
  return { expenses, missing: [...missing], settlement, version };
}

export async function gameRequest(
  body: Record<string, unknown>,
  schedule: (task: () => Promise<void>) => void,
) {
  const game =
    typeof body.gameId === "string" ? await getGame(body.gameId) : null;
  if (!game || game.deletedAt) throw new Failure(404, "Game unavailable.");
  const batch = game.beem ?? { status: "sent", receipts: [] };
  const { rows, revision } = await directory();
  const plan = planGame(game, rows);
  const edited = batch.settlement && batch.settlement !== plan.settlement;
  const stalled =
    batch.status === "sending" && Date.now() - (batch.updatedAt ?? 0) > 300_000;
  const progress: Progress = {
    status:
      stalled || (edited && batch.status === "ready") ? "review" : batch.status,
    receipts: batch.receipts,
    error: stalled
      ? "No progress for five minutes. Check GG. Further requests are locked."
      : edited && batch.status === "ready"
        ? "Settlement changed after a partial send. Check GG."
        : batch.error,
    total: plan.expenses.length,
    missing: plan.missing,
    version: plan.version,
    revision,
  };
  if (body.action === "status") return progress;
  if (
    body.action !== "send" ||
    progress.status !== "ready" ||
    body.version !== plan.version ||
    body.revision !== revision
  )
    throw new Failure(409, changed);
  if (!plan.expenses.length || plan.missing.length)
    throw new Failure(422, "Map all outstanding players first.");
  const live = planGame(game, reconcile(rows, await beem.members()));
  if (
    live.missing.length ||
    JSON.stringify(live.expenses) !== JSON.stringify(plan.expenses)
  )
    throw new Failure(409, "GG membership changed. Refresh the directory.");
  if (
    !(await updateBatch(
      game,
      {
        status: "sending",
        updatedAt: Date.now(),
        receipts: batch.receipts,
        settlement: plan.settlement,
      },
      true,
    ))
  )
    throw new Failure(409, changed);
  schedule(() => deliver(game, plan));
  return { ...progress, status: "sending", error: undefined };
}

// Persist an in-flight state before any POST. Ambiguous responses and crashes
// stay locked because Beem provides no idempotency key.
export async function deliver(
  game: GameDoc,
  plan: ReturnType<typeof planGame>,
) {
  const receipts = [...(game.beem?.receipts ?? [])];
  const settlement = plan.settlement;
  for (const { to, ...expense } of plan.expenses.slice(receipts.length)) {
    let receipt: Awaited<ReturnType<typeof beem.split>>;
    try {
      if (backupStatus() === "failing")
        throw new Failure(503, "Waiting for cloud backup. Retry when healthy.");
      const now = new Date();
      const message = `Poker bot #${game.number} ${game.title} (${formatDate(game.createdAt)}) - ${formatTime(now)} Sydney`;
      receipt = await beem.split({ ...expense, message });
    } catch (error) {
      const safe =
        error instanceof Failure && [422, 429, 503].includes(error.status);
      await updateBatch(game, {
        status: safe ? "ready" : "review",
        settlement: receipts.length ? settlement : undefined,
        receipts,
        error: safe
          ? error.errors
              .map((e) => (typeof e === "string" ? e : JSON.stringify(e)))
              .join(" ")
          : "Unconfirmed expense. Check GG before settling manually.",
      });
      return;
    }
    receipts.push({ to, ...receipt });
    if (
      !(await updateBatch(game, {
        updatedAt: Date.now(),
        status: receipts.length === plan.expenses.length ? "sent" : "sending",
        settlement,
        receipts: [...receipts],
      }))
    )
      return;
  }
}
