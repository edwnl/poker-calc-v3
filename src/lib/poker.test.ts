import assert from "node:assert/strict";
import { test } from "node:test";
import {
  matchPlayer,
  mergePlayers,
  net,
  parseMoney,
  settle,
  sum,
} from "./poker.ts";
import { parseLedger } from "./pokernow.ts";

const session = (
  names: string[],
  buyInSum: number,
  buyOutSum: number,
  inGame = 0,
) => ({ names, buyInSum, buyOutSum, inGame });

test("imports a ledger, merges accounts and settles it", () => {
  const { accounts, inCents } = parseLedger({
    playersInfos: {
      a: session(["Ann"], 2500, 0, 9000),
      b: session(["bobby2", "bobby"], 5000, 1000),
      c: session(["Bob"], 2500, 0),
    },
  });
  assert.equal(inCents, true);

  const aliases = [{ pokerNowName: "Bobby", playerName: "Bob" }];
  const players = mergePlayers(
    accounts.map((a) => ({
      name: matchPlayer(a.nicknames, aliases, ["Ann", "Bob"]),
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
