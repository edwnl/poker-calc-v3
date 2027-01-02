import {
  type AnyBulkWriteOperation,
  type Collection,
  type Db,
  MongoClient,
} from "mongodb";
import type { Batch, Directory } from "./beem.ts";
import {
  type Alias,
  type Game,
  type Group,
  mergePlayers,
  nameKey,
} from "./poker.ts";

type GroupDoc = Omit<Group, "id"> & { _id: string; createdAt: Date };

type GameState = Pick<Game, "groupId" | "number" | "title" | "players"> & {
  createdAt: Date;
  links?: string[];
  /** Archived games stay in the database, so nothing is ever lost. */
  deletedAt?: Date;
};

export type GameDoc = GameState & {
  beem?: Batch;
  _id: string;
  /** What the game looked like before each edit, oldest first. */
  versions?: (GameState & { replacedAt: Date; note: string })[];
};

type State = {
  db?: Promise<Db>;
  cloud?: Db;
  lastCloudAccess?: number;
  queue: Promise<void>;
  backup: "off" | "ok" | "failing";
  retry?: NodeJS.Timeout;
};

// Shared by every server bundle and kept across dev reloads.
const shared = globalThis as typeof globalThis & { pokerDb?: State };
shared.pokerDb ??= { queue: Promise.resolve(), backup: "off" };
const state = shared.pokerDb;

const RETRY_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DB_NAME = "poker";
// Without a socket timeout, a stalled connection would hang backups silently.
const options = { serverSelectionTimeoutMS: 5_000, socketTimeoutMS: 20_000 };

const collections = (db: Db) => ({
  traces: db.collection<{
    _id: string;
    createdAt: Date;
    events: Record<string, unknown>[];
  }>("beemErrors"),
  members: db.collection<Directory & { _id: string }>("beemMembers"),
  limits: db.collection<{
    _id: string;
    accepted: boolean;
    retryAt: Date;
    now: Date;
  }>("beemLimits"),
  groups: db.collection<GroupDoc>("groups"),
  games: db.collection<GameDoc>("games"),
});

/** Atlas pauses free clusters after 30 days without connections. */
async function keepCloudActive() {
  const { cloud, lastCloudAccess } = state;
  if (!cloud) return;
  if (
    lastCloudAccess !== undefined &&
    Date.now() - lastCloudAccess <= 15 * DAY_MS
  ) {
    return;
  }

  try {
    await cloud.command({ ping: 1 });
    state.lastCloudAccess = Date.now();
  } catch (error) {
    console.error("Cloud keepalive failed, will retry tomorrow:", error);
  }
}

/** Adds or updates every document, and never deletes. */
async function copy<T extends { _id: string }>(
  from: Collection<T>,
  to: Collection<T>,
) {
  const docs = (await from.find().toArray()) as T[];
  if (from.db === state.cloud) state.lastCloudAccess = Date.now();
  if (!docs.length) return;
  await to.bulkWrite(
    docs.map(
      (doc) =>
        ({
          replaceOne: {
            filter: { _id: doc._id },
            replacement: doc,
            upsert: true,
          },
        }) as unknown as AnyBulkWriteOperation<T>,
    ),
  );
  if (to.db === state.cloud) state.lastCloudAccess = Date.now();
}

async function connect() {
  const client = new MongoClient(
    process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017",
    options,
  );
  const db = (await client.connect()).db(DB_NAME);
  const local = collections(db);
  await local.games.createIndex({ groupId: 1, number: 1 }, { unique: true });
  await local.traces.createIndex({ "events.gameId": 1 });

  const cloudUri = process.env.CLOUD_MONGODB_URI;
  if (cloudUri) {
    if (!state.cloud) {
      state.cloud = new MongoClient(cloudUri, options).db(DB_NAME);
      setInterval(keepCloudActive, DAY_MS).unref();
    }
    if (!(await local.groups.findOne())) {
      // New server or lost volume: restore before anyone can save over the
      // backup. Groups go last, as they mark the restore as finished.
      const cloud = collections(state.cloud);
      await copy(cloud.games, local.games);
      await copy(cloud.members, local.members);
      await copy(cloud.groups, local.groups);
    }
  }
  await local.games.updateMany(
    { beem: { $exists: false } },
    { $set: { beem: { status: "sent", receipts: [] } } },
  );
  return db;
}

async function getCollections() {
  state.db ??= connect().catch((error) => {
    state.db = undefined; // try again on the next request
    throw error;
  });
  return collections(await state.db);
}

/**
 * Copies everything to the cloud database, one run at a time. The data is tiny,
 * so a full copy is cheap and also catches up on anything missed while offline.
 */
export function backup() {
  state.queue = state.queue.then(async () => {
    try {
      const local = await getCollections();
      if (!state.cloud) return;
      const cloud = collections(state.cloud);
      await copy(local.groups, cloud.groups);
      await copy(local.games, cloud.games);
      await copy(local.members, cloud.members);
      state.backup = "ok";
    } catch (error) {
      state.backup = "failing";
      console.error("Cloud backup failed, will retry:", error);
      clearTimeout(state.retry);
      state.retry = setTimeout(backup, RETRY_MS);
    }
  });
  return state.queue;
}

export const backupStatus = () => state.backup;

export async function gameTraces(gameId: string) {
  const { traces } = await getCollections();
  return traces.find({ "events.gameId": gameId }).toArray();
}

export async function logBeemError(
  _id: string,
  events: Record<string, unknown>[],
) {
  const { traces } = await getCollections();
  await traces.replaceOne(
    { _id },
    { createdAt: new Date(), events },
    { upsert: true },
  );
}

export async function savedDirectory() {
  const { members } = await getCollections();
  const doc = await members.findOne({ _id: "gg" });
  return { revision: doc?.revision ?? 0, rows: doc?.rows ?? [] };
}

export async function directory() {
  const { games } = await getCollections();
  const names = await games.distinct("players.name");
  return {
    ...(await savedDirectory()),
    names: Array.from(new Map(names.map((n) => [nameKey(n), n])).values()).sort(
      (a, b) => a.localeCompare(b),
    ),
  };
}

export async function storeDirectory({ revision, rows }: Directory) {
  const { members } = await getCollections();
  try {
    const result = await members.replaceOne(
      { _id: "gg", revision },
      { revision: revision + 1, rows },
      { upsert: revision === 0 },
    );
    if (!result.modifiedCount && !result.upsertedCount) return false;
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return false;
    throw error;
  }
  void backup();
  return true;
}

// Compare the entire prior batch so only its owner can advance the cursor.
export async function updateBatch(
  game: GameDoc,
  next: Batch,
  claim = false,
  transient = false,
) {
  const { games } = await getCollections();
  const result = await games.updateOne(
    {
      _id: game._id,
      beem: game.beem,
      ...(claim
        ? {
            players: game.players,
            deletedAt: { $exists: false },
            groupId: game.groupId,
            number: game.number,
            title: game.title,
            createdAt: game.createdAt,
          }
        : {}),
    },
    { $set: { beem: next } },
  );
  if (!result.matchedCount) return false;
  game.beem = next;
  if (!transient) await backup();
  return true;
}

// One atomic rolling window for all admins, Next workers and restarts.
export async function reserveBeemRequest(expense = false) {
  const { limits } = await getCollections();
  const positive = (value: string | undefined, fallback: number) =>
    Number.isSafeInteger(Number(value)) && Number(value) > 0
      ? Number(value)
      : fallback;
  const limit = positive(process.env.BEEM_REQUEST_LIMIT, 10);
  const windowMs = positive(process.env.BEEM_WINDOW_SECONDS, 60) * 1000;
  const result = await limits.findOneAndUpdate(
    { _id: "gg" },
    [
      {
        $set: {
          now: "$$NOW",
          times: {
            $filter: {
              input: { $ifNull: ["$times", []] },
              cond: { $gt: ["$$this", { $subtract: ["$$NOW", windowMs] }] },
            },
          },
        },
      },
      {
        $set: {
          accepted: { $lt: [{ $size: "$times" }, limit] },
          retryAt: { $add: [{ $first: "$times" }, windowMs] },
        },
      },
      ...(expense
        ? [
            {
              $set: {
                accepted: {
                  $and: [
                    "$accepted",
                    { $lte: [{ $ifNull: ["$nextExpense", "$$NOW"] }, "$$NOW"] },
                  ],
                },
                retryAt: { $cond: ["$accepted", "$nextExpense", "$retryAt"] },
              },
            },
            {
              $set: {
                nextExpense: {
                  $cond: [
                    "$accepted",
                    { $add: ["$$NOW", 6000] },
                    "$nextExpense",
                  ],
                },
              },
            },
          ]
        : []),
      {
        $set: {
          times: {
            $cond: [
              "$accepted",
              { $concatArrays: ["$times", ["$$NOW"]] },
              "$times",
            ],
          },
        },
      },
    ],
    { upsert: true, returnDocument: "after" },
  );
  if (!result) throw new Error("Missing request limit");
  return result.accepted
    ? 0
    : Math.max(
        1,
        Math.ceil((result.retryAt.getTime() - result.now.getTime()) / 1000),
      );
}

const day = new Intl.DateTimeFormat("en-AU", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Australia/Sydney",
});

export const formatDate = (date: Date) => day.format(date);

const time = new Intl.DateTimeFormat("en-AU", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Australia/Sydney",
});

export const formatTime = (date: Date) => time.format(date);

const isoDay = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Australia/Sydney",
});

/** As yyyy-mm-dd. */
export const formatDay = (date: Date) => isoDay.format(date);

/**
 * Everything the app shows. It is small, so the browser gets it all at once and
 * moving around needs no more requests. Newest groups first, oldest games first.
 */
export async function getData() {
  const { groups, games } = await getCollections();
  const [groupDocs, allGames] = await Promise.all([
    groups.find().toArray(),
    games
      .find({}, { projection: { versions: 0, beem: 0 } })
      .sort({ createdAt: 1, number: 1 })
      .toArray(),
  ]);
  const active = new Map(groupDocs.map((g) => [g._id, g.createdAt]));
  // Assign display numbers before filtering so archives and player views
  // share the group's chronology. Stored numbers break exact time ties.
  const counts = new Map<string, number>();
  const played: Game[] = [];
  const archive: Game[] = [];
  for (const doc of allGames) {
    const number = (counts.get(doc.groupId) ?? 0) + 1;
    counts.set(doc.groupId, number);
    if (doc.deletedAt) archive.push(toGame(doc, number));
    else {
      played.push(toGame(doc, number));
      active.set(doc.groupId, doc.createdAt);
    }
  }
  return {
    groups: groupDocs
      .sort((a, b) => Number(active.get(b._id)) - Number(active.get(a._id)))
      .map(({ _id, name, aliases }): Group => ({ id: _id, name, aliases })),
    games: played,
    archive,
  };
}

const toGame = (doc: GameDoc, number: number): Game => ({
  id: doc._id,
  groupId: doc.groupId,
  number,
  title: doc.title,
  players: doc.players,
  links: doc.links ?? [],
  date: formatDate(doc.createdAt),
  day: formatDay(doc.createdAt),
});

export async function getGroup(id: string) {
  return (await getCollections()).groups.findOne({ _id: id });
}

/** Every name in use, with the group's own spelling first. */
export async function getPlayerNames(groupId: string): Promise<string[]> {
  const { games } = await getCollections();
  const own: string[] = await games.distinct("players.name", { groupId });
  return [...own, ...(await games.distinct("players.name"))];
}

/** Same chronological position as getData, for a single outgoing request. */
export async function displayNumber(game: GameDoc) {
  const { games } = await getCollections();
  return games.countDocuments({
    groupId: game.groupId,
    $or: [
      { createdAt: { $lt: game.createdAt } },
      { createdAt: game.createdAt, number: { $lte: game.number } },
    ],
  });
}

/** Stable internal sequence for the unique index and tied timestamps. */
export async function getNextNumber(groupId: string) {
  const { games } = await getCollections();
  const last = await games.findOne({ groupId }, { sort: { number: -1 } });
  return (last?.number ?? 0) + 1;
}

export async function insertGroup(group: GroupDoc) {
  await (await getCollections()).groups.insertOne(group);
}

export async function renameGroup(id: string, name: string) {
  await (await getCollections()).groups.updateOne(
    { _id: id },
    { $set: { name } },
  );
}

export async function insertGame(game: GameDoc) {
  await (await getCollections()).games.insertOne({
    ...game,
    beem: { status: "ready", receipts: [] },
  });
}

export async function getGame(id: string) {
  return (await getCollections()).games.findOne({ _id: id });
}

/** Changes a game and keeps what it was before. */
export async function changeGame(
  { _id, versions, beem, ...before }: GameDoc,
  changes: Partial<GameState>,
  note: string,
) {
  const { deletedAt, ...set } = changes;
  const restoring = "deletedAt" in changes && !deletedAt;
  await (await getCollections()).games.updateOne(
    { _id },
    {
      $set: deletedAt ? { ...set, deletedAt } : set,
      ...(restoring && { $unset: { deletedAt: "" } }),
      $push: { versions: { ...before, replacedAt: new Date(), note } },
    },
  );
}

/** Renames a player in one group, or everywhere. Same names become one. */
export async function renamePlayer(from: string, to: string, groupId?: string) {
  const { groups, games } = await getCollections();
  const isPlayer = (name: string) => nameKey(name) === nameKey(from);
  const rename = (name: string) => (isPlayer(name) ? to : name);

  for (const game of await games.find(groupId ? { groupId } : {}).toArray()) {
    if (!game.players.some((p) => isPlayer(p.name))) continue;
    const players = mergePlayers(
      game.players.map((p) => ({ ...p, name: rename(p.name) })),
    );
    await changeGame(game, { players }, `Renamed ${from} to ${to}`);
  }
  for (const group of await groups
    .find(groupId ? { _id: groupId } : {})
    .toArray()) {
    const aliases = group.aliases.map((alias) => ({
      ...alias,
      playerName: rename(alias.playerName),
    }));
    await groups.updateOne({ _id: group._id }, { $set: { aliases } });
  }
}

/** Remembers which player each PokerNow name belongs to. Newest wins. */
export async function saveAliases(group: GroupDoc, added: Alias[]) {
  if (!added.length) return;
  const aliases = new Map(
    [...group.aliases, ...added].map((a) => [nameKey(a.pokerNowName), a]),
  );
  await (await getCollections()).groups.updateOne(
    { _id: group._id },
    { $set: { aliases: [...aliases.values()] } },
  );
}
