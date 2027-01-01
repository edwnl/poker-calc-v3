"use server";

import { ObjectId } from "mongodb";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { isAdmin, signIn, signOut } from "@/lib/auth";
import {
  backup,
  getGroup,
  getNextNumber,
  getPlayerNames,
  insertGame,
  insertGroup,
  renameGroup,
  saveAliases,
  updateGame,
} from "@/lib/db";
import { isAmount, mergePlayers, nameKey, net, sum } from "@/lib/poker";
import { fetchLedger } from "@/lib/pokernow";

type Result = { error: string } | { error?: undefined; id: string };

export type GameInput = {
  groupId: string;
  id?: string; // set when editing
  title: string;
  password?: string; // lets anyone who knows it save without signing in first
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
  if (!(await isAdmin()) && !(await signIn(String(input.password ?? "")))) {
    return { error: "Wrong password." };
  }
  const group = await getGroup(String(input.groupId));
  if (!group) return { error: "That group no longer exists." };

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

  const id = clean(input.id) || new ObjectId().toHexString();
  if (input.id) {
    if (!(await updateGame(id, { title, players }))) {
      return { error: "That game no longer exists." };
    }
  } else {
    await insertGame({
      _id: id,
      groupId: group._id,
      number: await getNextNumber(group._id),
      title,
      createdAt: new Date(),
      players,
    });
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

export async function deleteGame(id: string) {
  if (!(await isAdmin())) return;
  await updateGame(String(id), { deletedAt: new Date() });
  saved();
}
