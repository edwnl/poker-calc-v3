import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { notifyWinners } from "./discord.ts";

const game = {
  groupId: "group",
  number: 42,
  players: [
    { name: "Winner", buyIn: 0, cashOut: 1250 },
    { name: "One", buyIn: 700, cashOut: 0 },
    { name: "Two", buyIn: 350, cashOut: 0 },
    { name: "Guest", buyIn: 200, cashOut: 0 },
  ],
};
const discord = "123456789012345678";
const roster = {
  winner: { discord },
  One: { beem: "handle" },
  Two: { payid: true },
};
const original = process.env;
beforeEach(() => {
  process.env = {
    ...original,
    DISCORD_GROUP_ID: "group",
    DISCORD_TOKEN: "test",
    DISCORD_PLAYERS: JSON.stringify(roster),
  };
});
afterEach(() => {
  process.env = original;
});

test("sends a private breakdown with only Beem payers in the split", async (t) => {
  const post = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ id: "123" }),
  );
  assert.deepEqual(await notifyWinners(game), ["Winner — sent"]);
  assert.equal(post.mock.calls.length, 2);
  const [channel, message] = post.mock.calls.map((call) => call.arguments);
  assert.equal(channel[0], "https://discord.com/api/v10/users/@me/channels");
  assert.deepEqual(JSON.parse(channel[1]?.body as string), {
    recipient_id: discord,
  });
  assert.equal(message[0], "https://discord.com/api/v10/channels/123/messages");
  const body = JSON.parse(message[1]?.body as string);
  assert.deepEqual(body.allowed_mentions.parse, []);
  assert.ok(body.content.includes("Game #42 · Collect $12.50"));
  assert.ok(body.content.includes("Two (PayID) — $3.50"));
  assert.ok(body.content.includes("Guest (manual) — $2.00"));
  const params = new URL(body.components[0].components[0].url).searchParams;
  assert.equal(params.get("amount"), "700");
  assert.equal(params.get("handle"), "handle");
});

test("PayID winners get no Beem button", async (t) => {
  process.env.DISCORD_PLAYERS = JSON.stringify({
    ...roster,
    winner: { discord, payid: true },
  });
  const post = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ id: "123" }),
  );
  await notifyWinners(game);
  const body = JSON.parse(post.mock.calls[1].arguments[1]?.body as string);
  assert.deepEqual(body.components, []);
  assert.ok(body.content.includes("One (PayID)"));
});

test("wrong group, missing links and invalid mappings never send", async (t) => {
  const post = t.mock.method(globalThis, "fetch", async () => Response.error());
  await notifyWinners({ ...game, groupId: "other" });
  process.env.DISCORD_PLAYERS = "{}";
  assert.match((await notifyWinners(game))[0], /skipped/);
  for (const invalid of [
    "{",
    JSON.stringify({ ...roster, other: { discord } }),
    JSON.stringify({ ...roster, other: { beem: "HANDLE" } }),
    JSON.stringify({ ...roster, other: { discord: "invalid" } }),
  ]) {
    process.env.DISCORD_PLAYERS = invalid;
    assert.match((await notifyWinners(game))[0], /No messages sent/);
  }
  assert.equal(post.mock.calls.length, 0);
});

test("a failed DM does not prevent the next winner receiving theirs", async (t) => {
  process.env.DISCORD_PLAYERS = JSON.stringify({
    ...roster,
    Other: { discord: "222222222222222222" },
  });
  let i = 0;
  t.mock.method(globalThis, "fetch", async () =>
    ++i === 2 ? Response.error() : Response.json({ id: "123" }),
  );
  const players = [
    ...game.players,
    { name: "Other", buyIn: 0, cashOut: 100 },
    { name: "Third", buyIn: 100, cashOut: 0 },
  ];
  assert.deepEqual(await notifyWinners({ ...game, players }), [
    "Winner — delivery unconfirmed",
    "Other — sent",
  ]);
});
