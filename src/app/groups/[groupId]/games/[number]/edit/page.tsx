import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { GameForm } from "@/components/game-form";
import { isAdmin } from "@/lib/auth";
import { getGame, getPlayerNames } from "@/lib/db";

export const metadata: Metadata = { title: "Edit game" };

export default async function EditGamePage({
  params,
}: PageProps<"/groups/[groupId]/games/[number]/edit">) {
  if (!(await isAdmin())) redirect("/login");
  const { groupId, number } = await params;
  const game = (await getGame(groupId, Number(number))) ?? notFound();
  return (
    <GameForm
      groupId={groupId}
      knownNames={await getPlayerNames(groupId)}
      game={{ number: game.number, title: game.title, players: game.players }}
    />
  );
}
