import assert from "node:assert/strict";
import { test } from "node:test";
import {
  describeChanges,
  type Game,
  matchPlayer,
  mergePlayers,
  moneyFlow,
  net,
  parseMoney,
  settle,
  sum,
} from "./poker.ts";
import { findLinks, parseLedger } from "./pokernow.ts";

const session = (
  names: string[],
  buyInSum: number,
  buyOutSum: number,
  inGame = 0,
) => ({ names, buyInSum, buyOutSum, inGame });

test("imports a ledger, merges accounts and settles it", () => {
  const accounts = parseLedger({
    playersInfos: {
      a: session(["Ann"], 2500, 0, 9000),
      b: session(["bobby2", "bobby"], 5000, 1000),
      c: session(["Bob"], 2500, 0),
    },
  });

  const aliases = [{ pokerNowName: "Bobby", playerName: "Bob" }];
  const players = mergePlayers(
    accounts.map((a) => ({
      name: matchPlayer(a.nicknames, aliases, ["Ann", "Bob"]) ?? "",
      buyIn: a.buyIn,
      cashOut: a.cashOut,
    })),
  );
  assert.deepEqual(players, [
    { name: "Ann", buyIn: 2500, cashOut: 9000 },
    { name: "Bob", buyIn: 7500, cashOut: 1000 },
  ]);
  assert.deepEqual(settle(players), [{ from: "Bob", to: "Ann", amount: 6500 }]);
});

test("half cents still settle in whole cents", () => {
  const players = [
    { name: "A", buyIn: 0, cashOut: 4212.5 },
    { name: "B", buyIn: 1337.5, cashOut: 0 },
    { name: "C", buyIn: 2875, cashOut: 0 },
  ];
  assert.equal(sum(players.map(net)), 0);
  const transfers = settle(players);
  assert.ok(transfers.every((t) => Number.isInteger(t.amount)));
});

test("reads typed amounts", () => {
  assert.equal(parseMoney("$1,234.56"), 123456);
  assert.equal(parseMoney("92.125"), 9212.5);
  assert.equal(parseMoney(""), 0);
  assert.equal(parseMoney("-5"), null);
  assert.equal(parseMoney("1.2345"), null);
});

test("finds links inside messages", () => {
  assert.deepEqual(
    findLinks(
      "Join my poker game on Poker Now https://www.pokernow.com/games/pgl-vvFfgXNrM-BTAe3jREa6u",
    ),
    ["https://www.pokernow.com/games/pgl-vvFfgXNrM-BTAe3jREa6u"],
  );
  assert.deepEqual(findLinks("no link here"), []);
});

test("whole dollar games are read as dollars", () => {
  const [account] = parseLedger({
    playersInfos: { a: session(["Ann"], 25, 40) },
  });
  assert.equal(account.buyIn, 2500);
});

test("describes edits", () => {
  const before = {
    title: "Old",
    group: "2027",
    date: "1 Jan 2027",
    links: [],
    players: [
      { name: "Tim", buyIn: 2500, cashOut: 0 },
      { name: "Ann", buyIn: 2500, cashOut: 5000 },
    ],
  };
  const after = {
    ...before,
    title: "New",
    players: [
      { name: "Tim Han", buyIn: 2500, cashOut: 0 },
      { name: "Ann", buyIn: 2000, cashOut: 5000 },
    ],
  };
  assert.deepEqual(describeChanges(before, after), [
    "Title: Old → New",
    "Tim → Tim Han",
    "Ann in: $25.00 → $20.00",
  ]);
});

test("adds up payouts between players", () => {
  const game = (...results: [string, number][]) =>
    ({
      players: results.map(([name, net]) => ({
        name,
        buyIn: 5000,
        cashOut: 5000 + net,
      })),
    }) as Game;
  const games = [
    game(["Ann", 3000], ["Bob", -3000]),
    game(["ann", 1000], ["Bob", -500], ["Cat", -500]),
    game(["Bob", 200], ["Dan", -200]),
  ];
  const everyone = moneyFlow(games, 10);
  assert.deepEqual(everyone.received, [
    { name: "ann", total: 4000 },
    { name: "Bob", total: 200 },
  ]);
  assert.deepEqual(moneyFlow(games, 2).paid, [
    { name: "Bob", total: 3500 },
    { name: "2 others", total: 700 },
  ]);
});
