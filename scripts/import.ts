// Loads an exported history file: npm run import -- data/history.json
// Existing groups and games are left alone, so it is safe to run again.
import { readFile } from "node:fs/promises";
import { MongoClient } from "mongodb";

type Export = {
  groups: {
    id: string;
    name: string;
    createdAt: string;
    aliases: { pokerNowName: string; playerName: string }[];
    games: {
      id: string;
      gameNumber: number;
      title: string;
      createdAt: string;
      players: { name: string; buyIn: number; cashOut: number }[];
    }[];
  }[];
};

/** Keeps half cents, and drops floating point noise. */
const cents = (dollars: number) => Math.round(dollars * 1000) / 10;

const file = process.argv[2] ?? "data/history.json";
const { groups }: Export = JSON.parse(await readFile(file, "utf8"));
const client = new MongoClient(
  process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017",
);
const db = client.db("poker");

const insertMissing = (name: string, docs: { _id: string }[]) =>
  db.collection<{ _id: string }>(name).bulkWrite(
    docs.map(({ _id, ...doc }) => ({
      updateOne: {
        filter: { _id },
        update: { $setOnInsert: doc },
        upsert: true,
      },
    })),
  );

const games = await insertMissing(
  "games",
  groups.flatMap((group) =>
    group.games.map((game) => ({
      _id: game.id,
      groupId: group.id,
      number: game.gameNumber,
      title: game.title,
      createdAt: new Date(game.createdAt),
      players: game.players.map((player) => ({
        name: player.name,
        buyIn: cents(player.buyIn),
        cashOut: cents(player.cashOut),
      })),
    })),
  ),
);
const added = await insertMissing(
  "groups",
  groups.map(({ id, name, createdAt, aliases }) => ({
    _id: id,
    name,
    createdAt: new Date(createdAt),
    aliases,
  })),
);
console.log(
  `Added ${added.upsertedCount} groups and ${games.upsertedCount} games.`,
);
await client.close();
