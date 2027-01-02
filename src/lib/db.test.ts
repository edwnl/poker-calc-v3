import assert from "node:assert/strict";
import { test } from "node:test";
import { Collection, Db, MongoClient } from "mongodb";
import { backup, backupStatus } from "./db.ts";

const DAY = 86_400_000;

test("only confirmed cloud access postpones the daily keepalive", async (t) => {
  process.env.MONGODB_URI = "mongodb://local.test";
  process.env.CLOUD_MONGODB_URI = "mongodb://cloud.test";
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: 0 });
  t.mock.method(
    MongoClient.prototype,
    "connect",
    async function (this: MongoClient) {
      return this;
    },
  );
  t.mock.method(Collection.prototype, "createIndex", async () => {});
  t.mock.method(Collection.prototype, "updateMany", async () => ({}));
  t.mock.method(Collection.prototype, "findOne", async () => null);
  let docs: { _id: string }[] = [];
  t.mock.method(Collection.prototype, "find", () => ({
    toArray: async () => docs,
  }));
  t.mock.method(Collection.prototype, "bulkWrite", async () => {});
  const ping = t.mock.method(Db.prototype, "command", async () => ({ ok: 1 }));
  const log = t.mock.method(console, "error", () => {});

  // Even an empty restore reads the cloud. Empty backups don't touch it.
  await backup();
  t.mock.timers.tick(14 * DAY);
  await backup();
  t.mock.timers.tick(DAY);
  assert.equal(ping.mock.callCount(), 0);
  t.mock.timers.tick(DAY);
  await Promise.resolve();
  assert.equal(ping.mock.callCount(), 1);
  assert.deepEqual(ping.mock.calls[0].arguments, [{ ping: 1 }]);
  const target = ping.mock.calls[0].this;
  assert.ok(target instanceof Db);
  assert.equal(target.client.options.hosts[0].host, "cloud.test");

  t.mock.timers.tick(10 * DAY);
  assert.equal(ping.mock.callCount(), 1);
  docs = [{ _id: "group" }];
  await backup();
  t.mock.timers.tick(15 * DAY);
  assert.equal(ping.mock.callCount(), 1);

  ping.mock.mockImplementationOnce(async () => {
    throw new Error("offline");
  });
  t.mock.timers.tick(DAY);
  await Promise.resolve();
  assert.equal(log.mock.callCount(), 1);
  assert.equal(backupStatus(), "ok");
  t.mock.timers.tick(DAY);
  assert.equal(ping.mock.callCount(), 3);
});
