import {
  type AnyBulkWriteOperation,
  type Collection,
  type Db,
  MongoClient,
} from "mongodb";
import { type Alias, type Game, type Group, nameKey } from "./poker";

type GroupDoc = Omit<Group, "id"> & { _id: string; createdAt: Date };

type GameDoc = Omit<Game, "id" | "date"> & {
  _id: string;
  createdAt: Date;
  /** Deleted games stay in the database, so nothing is ever lost. */
  deletedAt?: Date;
};

type State = {
  db?: Promise<Db>;
  cloud?: MongoClient;
  queue: Promise<void>;
  backup: "off" | "ok" | "failing";
  retry?: NodeJS.Timeout;
};

// Shared by every server bundle and kept across dev reloads.
const shared = globalThis as typeof globalThis & { pokerDb?: State };
shared.pokerDb ??= { queue: Promise.resolve(), backup: "off" };
const state = shared.pokerDb;

const RETRY_MS = 60_000;
const DB_NAME = "poker";
// Without a socket timeout, a stalled connection would hang backups silently.
const options = { serverSelectionTimeoutMS: 5_000, socketTimeoutMS: 20_000 };

const collections = (db: Db) => ({
  groups: db.collection<GroupDoc>("groups"),
  games: db.collection<GameDoc>("games"),
});

/** Adds or updates every document, and never deletes. */
async function copy<T extends { _id: string }>(
  from: Collection<T>,
  to: Collection<T>,
) {
  const docs = (await from.find().toArray()) as T[];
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
}

async function connect() {
  const client = new MongoClient(
    process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017",
    options,
  );
  const db = (await client.connect()).db(DB_NAME);
  const local = collections(db);
  await local.games.createIndex({ groupId: 1, number: 1 }, { unique: true });

  if (process.env.CLOUD_MONGODB_URI) {
    state.cloud ??= new MongoClient(process.env.CLOUD_MONGODB_URI, options);
    if (!(await local.groups.findOne())) {
      // New server or lost volume: restore before anyone can save over the
      // backup. Groups go last, as they mark the restore as finished.
      const cloud = collections(state.cloud.db(DB_NAME));
      await copy(cloud.games, local.games);
      await copy(cloud.groups, local.groups);
    }
  }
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
      const cloud = collections(state.cloud.db(DB_NAME));
      await copy(local.groups, cloud.groups);
      await copy(local.games, cloud.games);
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

const live = { deletedAt: { $exists: false } };

const day = new Intl.DateTimeFormat("en-AU", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Australia/Sydney",
});

export const formatDate = (date: Date) => day.format(date);

/**
 * Everything the app shows. It is small, so the browser gets it all at once and
 * moving around needs no more requests. Newest groups first, oldest games first.
 */
export async function getData() {
  const { groups, games } = await getCollections();
  const [groupDocs, gameDocs] = await Promise.all([
    groups.find().toArray(),
    games.find(live).sort({ createdAt: 1 }).toArray(),
  ]);
  const active = new Map(groupDocs.map((g) => [g._id, g.createdAt]));
  for (const game of gameDocs) active.set(game.groupId, game.createdAt);
  return {
    groups: groupDocs
      .sort((a, b) => Number(active.get(b._id)) - Number(active.get(a._id)))
      .map(({ _id, name, aliases }): Group => ({ id: _id, name, aliases })),
    games: gameDocs.map(
      ({ _id, groupId, number, title, createdAt, players }): Game => ({
        id: _id,
        groupId,
        number,
        title,
        players,
        date: formatDate(createdAt),
      }),
    ),
  };
}

export async function getGroup(id: string) {
  return (await getCollections()).groups.findOne({ _id: id });
}

/** Every name used in a group. */
export async function getPlayerNames(groupId: string): Promise<string[]> {
  const { games } = await getCollections();
  return games.distinct("players.name", { groupId, ...live });
}

/** Numbers count up within a group. Deleted games keep theirs. */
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
  await (await getCollections()).games.insertOne(game);
}

export async function updateGame(
  id: string,
  changes: Partial<Pick<GameDoc, "title" | "players" | "deletedAt">>,
) {
  const { games } = await getCollections();
  const result = await games.updateOne({ _id: id, ...live }, { $set: changes });
  return result.matchedCount > 0;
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
