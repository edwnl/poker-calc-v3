import assert from "node:assert/strict";
import test from "node:test";
import { gameTime, playedFields } from "./game-time.ts";
import { firstHand, pokerStart } from "./pokernow.ts";

test("Sydney game times follow daylight saving and reject impossible dates", () => {
  assert.equal(
    gameTime("2026-01-01", "00:15")?.toISOString(),
    "2025-12-31T13:15:00.000Z",
  );
  assert.equal(
    gameTime("2026-06-01", "00:15")?.toISOString(),
    "2026-05-31T14:15:00.000Z",
  );
  assert.equal(gameTime("2026-10-04", "02:30"), null);
  assert.equal(gameTime("2026-02-29", "15:00"), null);
  const original = "2026-04-04T16:30:32.594Z";
  assert.equal(
    gameTime("2026-04-05", "02:30", original)?.toISOString(),
    original,
  );
});

test("blank time uses save time, respecting a manually selected day", () => {
  const now = new Date("2026-01-10T14:10:12.789Z");
  assert.deepEqual(gameTime("2026-01-11", "", undefined, now), now);
  assert.equal(
    gameTime("2025-07-02", "", undefined, now)?.toISOString(),
    "2025-07-01T15:10:00.000Z",
  );
});

test("Poker Now imports first hand only and preserves exact time", () => {
  const later = '"-- starting hand #10 --",2025-01-01T15:00:00Z,2';
  const csv =
    later +
    '\r\n"-- starting hand #1 (dealer: ""A, B"") --","2025-01-01 14:23:47.567",1';
  const expected = playedFields(new Date("2025-01-01T14:23:47.567Z"));
  assert.equal(expected.day, "2025-01-02");
  assert.equal(expected.time, "01:23");
  assert.deepEqual(firstHand(csv), expected);
  assert.deepEqual(pokerStart(expected.playedAt), expected);
  assert.equal(firstHand(later), undefined);
  assert.equal(pokerStart(undefined), undefined);
  assert.equal(pokerStart("invalid"), undefined);
});
