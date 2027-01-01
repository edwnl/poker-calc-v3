"use server";

import { ObjectId } from "mongodb";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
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
import { isAmount, mergePlayers, net, sum } from "@/lib/poker";
import { fetchLedger } from "@/lib/pokernow";

export type FormState = { error: string } | null;

export type GameInput = {
  groupId: string;
  number?: number; // set when editing
  title: string;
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

export async function login(_: FormState, form: FormData): Promise<FormState> {
  if (!(await signIn(String(form.get("password") ?? "")))) {
    return { error: "Wrong password." };
  }
  redirect("/");
}

export async function logout() {
  await signOut();
  revalidatePath("/", "layout");
}

export async function saveGroup(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!(await isAdmin())) return SIGNED_OUT;
  const name = clean(form.get("name"));
  if (!name) return { error: "Enter a name." };
  const id = clean(form.get("id"));
  if (id) {
    await renameGroup(id, name);
  } else {
    await insertGroup({
      _id: new ObjectId().toHexString(),
      name,
      createdAt: new Date(),
      aliases: [],
    });
  }
  saved();
  return null;
}

export async function importLedger(link: string) {
  if (!(await isAdmin())) return SIGNED_OUT;
  return fetchLedger(String(link));
}

export async function saveGame(input: GameInput): Promise<FormState> {
  if (!(await isAdmin())) return SIGNED_OUT;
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

  let number = Number(input.number ?? 0);
  if (number) {
    if (!(await updateGame(group._id, number, { title, players }))) {
      return { error: "That game no longer exists." };
    }
  } else {
    number = await getNextNumber(group._id);
    await insertGame({
      _id: new ObjectId().toHexString(),
      groupId: group._id,
      number,
      title,
      createdAt: new Date(),
      players,
    });
  }

  const names = mergePlayers(players);
  await saveAliases(
    group,
    rows.flatMap((row) =>
      row.nicknames.map(clean).map((pokerNowName) => ({
        pokerNowName,
        playerName:
          names.find((p) => p.name.toLowerCase() === row.name.toLowerCase())
            ?.name ?? row.name,
      })),
    ),
  );
  saved();
  redirect(`/groups/${group._id}/games/${number}`);
}

export async function deleteGame(groupId: string, number: number) {
  if (!(await isAdmin())) return;
  await updateGame(String(groupId), Number(number), { deletedAt: new Date() });
  saved();
  redirect(`/groups/${groupId}/games`);
}
