// Run only against a disposable local mongod. No real Beem transport is used.
import assert from "node:assert/strict";
import { MongoClient } from "mongodb";
import { gameRequest, manageMembers } from "../src/lib/beem-games.ts";
import { beem, Failure } from "../src/lib/beem-server.ts";
import { gamePaymentHistory } from "../src/lib/beem-trace.ts";
import {
  changeGame,
  displayNumber,
  getData,
  getGame,
  insertGame,
  reserveBeemRequest,
} from "../src/lib/db.ts";
import { standings } from "../src/lib/poker.ts";

process.env.MONGODB_URI = "mongodb://127.0.0.1:27994";
process.env.CLOUD_MONGODB_URI = "";
process.env.BEEM_REQUEST_LIMIT = "3";
process.env.BEEM_WINDOW_SECONDS = "60";
const client = await new MongoClient(process.env.MONGODB_URI).connect();
const db = client.db("poker");
assert.equal(
  (await db.listCollections().toArray()).length,
  0,
  "Use a fresh test database.",
);
const game = {
  _id: "old",
  groupId: "gg",
  number: 1,
  title: "Friday",
  createdAt: new Date(),
  players: [
    { name: "Alice", buyIn: 100, cashOut: 150 },
    { name: "Bob", buyIn: 100, cashOut: 140 },
    { name: "Carl", buyIn: 100, cashOut: 10 },
  ],
};
await db.collection<typeof game>("games").insertOne(game);
const status = (gameId = "new") =>
  gameRequest({ action: "status", gameId }, () => assert.fail());
assert.equal((await status("old")).status, "sent");
await insertGame({ ...game, _id: "new", number: 2 });
assert.equal((await status()).missing.length, 2);
const members = game.players.map(({ name }) => ({
  handle: name.toLowerCase(),
  member_id: name,
  user_id: `uid-${name}`,
}));
beem.members = async () => members;
const list = await manageMembers({ action: "refresh" });
assert.ok("rows" in list);
let revision = list.revision;
for (const member of members) {
  const body = {
    action: "map",
    ...member,
    handle: `@${member.handle.toUpperCase()}`,
    name: member.member_id,
    revision,
    member_id: "forged",
  };
  await assert.rejects(manageMembers({ ...body, user_id: "forged" }));
  await assert.rejects(manageMembers({ ...body, name: "stranger" }));
  const mapped = await manageMembers(body);
  assert.ok("rows" in mapped);
  assert.equal(
    mapped.rows.find((r) => r.name === body.name)?.member_id,
    member.member_id,
  );
  revision = mapped.revision;
}
let lookups = 0;
beem.members = async () => {
  lookups++;
  return members;
};
const saveAll = (names: string[]) =>
  manageMembers({
    action: "map",
    revision,
    changes: names.map((name, i) => ({ ...members[i], name })),
  });
const swapped = await saveAll(["bob", "Alice"]);
assert.equal(lookups, 1);
assert.ok("rows" in swapped);
assert.deepEqual(
  swapped.rows.map((row) => row.name),
  ["Bob", "Alice", "Carl"],
);
await assert.rejects(saveAll(["Alice", "Bob"])); // stale revision
revision = swapped.revision;
await assert.rejects(saveAll(["", "Carl"]));
await assert.rejects(saveAll(["", "unknown"]));
assert.deepEqual(await manageMembers({ action: "saved" }), swapped);
const cleared = await saveAll(["", ""]);
assert.ok("rows" in cleared);
assert.deepEqual(
  cleared.rows.map((row) => row.name),
  ["", "", "Carl"],
);
revision = cleared.revision;
await saveAll(["Alice", "Bob"]);
const tasks: (() => Promise<void>)[] = [];
beem.members = async () => assert.fail("Sending must not fetch GG membership");
const send = async () =>
  gameRequest({ ...(await status()), action: "send", gameId: "new" }, (task) =>
    tasks.push(task),
  );
const results = await Promise.allSettled([send(), send()]);
assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
assert.equal(tasks.length, 1);
const initial = await status();
assert.equal(initial.active?.phase, "delay");
assert.ok((initial.active?.until ?? 0) > Date.now() + 4000);
const posts: string[] = [];
beem.split = async (expense) => {
  assert.match(expense.message, /Poker bot #2 Friday.*Sydney/);
  assert.deepEqual(expense.payer_members, [
    { amount: expense.amount, payer_member_id: "Carl" },
  ]);
  posts.push(expense.payee_member_id);
  if (posts.length === 2) throw new Failure(400, "invalid payer");
  return { id: String(posts.length), amount: expense.amount };
};
await tasks[0]();
assert.equal((await status()).receipts.length, 1);
const failed = await status();
assert.equal(failed.failedTo, "Bob");
assert.deepEqual(failed.resolved, ["Alice"]);
assert.equal(failed.error, "invalid payer");
assert.ok(failed.traceId);
const failure = await db
  .collection<{ _id: string; events: { event: string }[] }>("beemErrors")
  .findOne({ _id: failed.traceId });
assert.ok(failure?.events.some((e) => e.event === "receipt"));
assert.equal(failure?.events.at(-1)?.event, "error");
const manual = await gameRequest(
  { ...failed, action: "resolve", gameId: "new", to: "Bob" },
  () => assert.fail(),
);
assert.equal(manual.error, undefined);
assert.equal(manual.failedTo, undefined);
assert.equal(manual.traceId, undefined);
assert.deepEqual(manual.outstanding, []);
assert.equal((await status()).error, undefined);
await gameRequest(
  { ...manual, action: "reopen", gameId: "new", to: "Bob" },
  () => assert.fail(),
);
assert.equal((await status()).error, undefined);
await send();
await tasks[1]();
assert.deepEqual(posts, ["Alice", "Bob", "Bob"]);
assert.equal((await status()).status, "sent");
const saved = await getGame("new");
assert.ok(saved);
assert.ok(saved.recordedAt instanceof Date);
await changeGame(saved, { title: "Changed" }, "Edited");
assert.deepEqual((await getGame("new"))?.recordedAt, saved.recordedAt);
await assert.rejects(send());
await insertGame({ ...game, _id: "uncertain", number: 3 });
beem.split = async () => {
  throw new Failure(502, "unknown");
};
await gameRequest(
  { ...(await status("uncertain")), gameId: "uncertain", action: "send" },
  (task) => tasks.push(task),
);
await tasks[2]();
assert.equal((await status("uncertain")).status, "review");
await insertGame({ ...game, _id: "one", number: 4 });
const change = async (action: string, to: string, receiptId?: string) =>
  gameRequest(
    { ...(await status("one")), action, to, gameId: "one", receiptId },
    (task) => tasks.push(task),
  );
assert.deepEqual((await change("resolve", "Bob")).outstanding, ["Alice"]);
await assert.rejects(change("send", "Bob"));
assert.deepEqual((await change("reopen", "Bob")).outstanding, ["Alice", "Bob"]);
const sent: string[] = [];
beem.split = async (expense, trace) => {
  await trace?.phase("posting");
  assert.equal((await status("one")).active?.phase, "posting");
  sent.push(expense.payee_member_id);
  return { id: `new-${sent.length}`, amount: expense.amount };
};
await change("send", "Bob");
assert.equal((await status("one")).active?.phase, "delay");
await tasks[3]();
const delivered = await status("one");
assert.deepEqual(delivered.resolved, ["Bob"]);
assert.equal(delivered.receipts[0].id, "new-1");
await assert.rejects(change("resolve", "Bob"));
await assert.rejects(change("send", "Bob"));
await assert.rejects(change("resend", "Bob", "new-1"));
await assert.rejects(change("reopen", "Bob"));
await assert.rejects(change("reopen", "Bob", "wrong"));
const reopened = await change("reopen", "Bob", "new-1");
assert.equal(reopened.receipts.length, 0);
assert.deepEqual(reopened.outstanding, ["Alice", "Bob"]);
assert.ok(!JSON.stringify((await getGame("one"))?.beem).includes("new-1"));
await change("send", "Bob");
await tasks[4]();
assert.deepEqual(sent, ["Bob", "Bob"]);
assert.deepEqual(
  (await status("one")).receipts.map((r) => r.id),
  ["new-2"],
);
const one = await getGame("one");
assert.ok(one);
assert.deepEqual(
  one.beem?.history?.map((e) => e.action),
  ["resolved", "reopened", "sent", "reopened", "sent"],
);
assert.ok(!("history" in (await status("one"))));
const history = await gamePaymentHistory(saved);
assert.deepEqual(
  history.map((e) => e.action),
  ["sent", "reopened", "resolved", "failed", "sent"],
);
const rejection = history.find((e) => e.action === "failed");
assert.equal(rejection?.traceId, failed.traceId);
assert.equal(rejection?.to, "Bob");
assert.equal(rejection?.amount, 40);
assert.equal(rejection?.status, 400);
await assert.rejects(change("reopen", "Bob", "new-1"));
await insertGame({ ...game, _id: "cancel", number: 5 });
const start = async (to?: string) =>
  gameRequest(
    { ...(await status("cancel")), gameId: "cancel", action: "send", to },
    (task) => tasks.push(task),
  );
const cancel = (runId?: string) =>
  gameRequest({ action: "cancel", gameId: "cancel", runId }, () =>
    assert.fail(),
  );
const first = await start("Alice");
const delayed = tasks.pop()?.();
assert.equal((await cancel(first.traceId)).status, "ready");
const second = await start();
await assert.rejects(cancel(first.traceId));
const posted: string[] = [];
beem.split = async (expense, trace) => {
  await trace?.phase("posting");
  posted.push(expense.payee_member_id);
  assert.equal((await cancel(second.traceId)).active?.stopping, true);
  return { id: "keep", amount: expense.amount };
};
await Promise.all([delayed, tasks.pop()?.()]);
assert.deepEqual(posted, ["Alice"]);
const partial = await status("cancel");
assert.equal(partial.status, "ready");
assert.equal(partial.receipts[0].id, "keep");
assert.deepEqual(partial.outstanding, ["Bob"]);
assert.deepEqual(
  (await getGame("cancel"))?.beem?.history?.map((e) => [e.action, e.to]),
  [
    ["cancelled", "Alice"],
    ["cancelled", "Bob"],
    ["sent", "Alice"],
  ],
);
const retry = await start();
assert.deepEqual(retry.active?.queue, ["Bob"]);
beem.split = async (_, trace) => {
  await trace?.phase("limit", Date.now() + 6000);
  await cancel(retry.traceId);
  await trace?.phase("posting");
  assert.fail("Cancelled request reached transport");
};
await tasks.pop()?.();
assert.equal((await status("cancel")).error, undefined);
assert.equal((await status("cancel")).status, "ready");
assert.equal(await reserveBeemRequest(true), 0);
assert.ok((await reserveBeemRequest(true)) > 0);
const slots = await Promise.all(
  Array.from({ length: 10 }, () => reserveBeemRequest()),
);
assert.equal(slots.filter((n) => !n).length, 2);
// A late entry belongs at its played time, including in individual histories.
for (const [number, hour] of [
  [1, 10],
  [2, 11],
  [3, 8],
  [4, 10],
]) {
  await insertGame({
    ...game,
    groupId: "dates",
    _id: `date-${number}`,
    number,
    createdAt: new Date(Date.UTC(2027, 0, 1, hour)),
    ...(number === 4 ? { deletedAt: new Date() } : {}),
  });
}
const data = await getData();
assert.ok(!JSON.stringify(data).includes("recordedAt"));
const dated = data.games.filter((g) => g.groupId === "dates");
assert.deepEqual(
  dated.map((g) => [g.id, g.number]),
  [
    ["date-3", 1],
    ["date-1", 2],
    ["date-2", 4],
  ],
);
assert.equal(data.archive.find((g) => g.id === "date-4")?.number, 3);
assert.deepEqual(
  standings(dated)[0].history.map((p) => [p.game.number, p.total]),
  [
    [1, 50],
    [2, 100],
    [4, 150],
  ],
);
for (const row of dated) {
  const doc = await getGame(row.id);
  assert.ok(doc);
  assert.equal(await displayNumber(doc), row.number);
}
console.log(
  "GG migration, mappings, concurrent sends, recovery and shared throttling passed",
);
process.exit(0);
