"use server";

import { ObjectId } from "mongodb";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { isAdmin, signIn, signOut } from "@/lib/auth";
import { gamePaymentHistory } from "@/lib/beem-trace";
import {
  backup,
  changeGame,
  formatDate,
  formatTime,
  getData,
  getGame,
  getGroup,
  getNextNumber,
  getPlayerNames,
  insertGame,
  insertGroup,
  renamePlayer as rename,
  renameGroup,
  saveAliases,
} from "@/lib/db";
import { formatClock, gameTime } from "@/lib/game-time";
import {
  describeChanges,
  isAmount,
  mergePlayers,
  nameKey,
  net,
  sum,
} from "@/lib/poker";
import { fetchLedger, findLinks } from "@/lib/pokernow";

type Result = { error: string } | { error?: undefined; id: string };

export type GameDetails = {
  title: string;
  groupId: string;
  day: string; // yyyy-mm-dd
  time: string;
  playedAt?: string;
  links: string; // any text with PokerNow links in it
};

export type GameInput = GameDetails & {
  id?: string; // set when editing
  rows: {
    name: string;
    buyIn: number;
    cashOut: number;
    nicknames: string[];
  }[];
};

const SIGNED_OUT = { error: "Sign in as admin first." };

const clean = (value: unknown) =>
  typeof value === "string"
    ? value.trim().replace(/\s+/g, " ").slice(0, 100)
    : "";

/** Refreshes the pages, and backs up once the response is on its way. */
function saved() {
  revalidatePath("/", "layout");
  after(backup);
}

export async function login(password: string) {
  const correct = await signIn(String(password));
  if (correct) revalidatePath("/", "layout");
  return correct;
}

export async function logout() {
  await signOut();
  revalidatePath("/", "layout");
}

/** Adds a group, or renames the one with this id. */
export async function saveGroup(input: {
  id?: string;
  name: string;
}): Promise<Result> {
  if (!(await isAdmin())) return SIGNED_OUT;
  const name = clean(input.name);
  if (!name) return { error: "Enter a name." };
  const id = clean(input.id) || new ObjectId().toHexString();
  if (input.id) {
    await renameGroup(id, name);
  } else {
    await insertGroup({ _id: id, name, createdAt: new Date(), aliases: [] });
  }
  saved();
  return { id };
}

/** Anyone can import, as it only reads a public ledger. */
export async function importLedger(link: string) {
  return fetchLedger(String(link));
}

export async function saveGame(input: GameInput): Promise<Result> {
  if (!(await isAdmin())) return SIGNED_OUT;
  const existing = input.id ? await getGame(String(input.id)) : null;
  if (input.id && !existing) return { error: "That game no longer exists." };
  const group = await getGroup(String(input.groupId));
  if (!group) return { error: "Pick a group." };

  const title = clean(input.title);
  if (!title) return { error: "Enter a title." };

  const rows = input.rows.map((row) => ({ ...row, name: clean(row.name) }));
  if (!rows.every((r) => r.name && isAmount(r.buyIn) && isAmount(r.cashOut))) {
    return { error: "Check the names and amounts." };
  }
  const players = mergePlayers(
    rows.map(({ name, buyIn, cashOut }) => ({ name, buyIn, cashOut })),
    await getPlayerNames(group._id),
  );
  if (players.length < 2) return { error: "Add at least two players." };
  if (sum(players.map(net)) !== 0) {
    return { error: "Buy-ins and cash-outs must match." };
  }

  const recordedAt = new Date();
  const createdAt = gameTime(
    input.day,
    input.time,
    input.playedAt ?? existing?.createdAt.toISOString(),
    recordedAt,
  );
  if (!createdAt) return { error: "Pick a valid Sydney date and time." };

  const moved = existing?.groupId !== group._id;
  const game = {
    groupId: group._id,
    number:
      existing && !moved ? existing.number : await getNextNumber(group._id),
    title,
    createdAt,
    links: findLinks(String(input.links)),
    players,
  };
  const id = existing?._id ?? new ObjectId().toHexString();
  if (existing) {
    await changeGame(existing, game, "Edited");
  } else {
    await insertGame({ _id: id, ...game, recordedAt });
  }

  await saveAliases(
    group,
    rows.flatMap((row) =>
      row.nicknames.map(clean).map((pokerNowName) => ({
        pokerNowName,
        playerName:
          players.find((p) => nameKey(p.name) === nameKey(row.name))?.name ??
          row.name,
      })),
    ),
  );
  saved();
  return { id };
}

/** Moves a game to the archive, or back out of it. */
export async function archiveGame(id: string, archived: boolean) {
  if (!(await isAdmin())) return;
  const game = await getGame(String(id));
  if (!game || Boolean(game.deletedAt) === archived) return;
  await changeGame(
    game,
    { deletedAt: archived ? new Date() : undefined },
    archived ? "Deleted" : "Restored from archive",
  );
  saved();
}

export async function renamePlayer(from: string, to: string, groupId?: string) {
  if (!(await isAdmin())) return SIGNED_OUT;
  const name = clean(to);
  if (!name) return { error: "Enter a name." };
  await rename(String(from), name, groupId && String(groupId));
  saved();
  return { name };
}

/** Every version of a game, newest first. */
export async function getVersions(id: string) {
  if (!(await isAdmin())) return { versions: [], payments: [] };
  const game = await getGame(String(id));
  if (!game) return { versions: [], payments: [] };
  const { groups } = await getData();
  const { versions = [], ...current } = game;
  const states = [...versions, current].map((state) => ({
    title: state.title,
    group: groups.find((g) => g.id === state.groupId)?.name ?? "",
    date: `${formatDate(state.createdAt)} ${formatClock(state.createdAt)}`,
    links: state.links ?? [],
    players: state.players,
  }));
  return {
    payments: await gamePaymentHistory(game),
    versions: states
      .map((state, i) => ({
        index: i,
        note: i ? versions[i - 1].note : "Original",
        time: i ? formatTime(versions[i - 1].replacedAt) : "",
        changes: i ? describeChanges(states[i - 1], state) : [],
        current: i === versions.length,
      }))
      .reverse(),
  };
}

/** Brings back an old version, as a new one. Group and number stay. */
export async function restoreVersion(id: string, index: number) {
  if (!(await isAdmin())) return;
  const game = await getGame(String(id));
  const version = game?.versions?.[Number(index)];
  if (!game || !version) return;
  const { title, createdAt, links = [], players } = version;
  await changeGame(
    game,
    { title, createdAt, links, players },
    "Restored an older version",
  );
  saved();
}
