import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { GameForm } from "@/components/game-form";
import { isAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { getGroup, getPlayerNames } from "@/lib/db";

export const metadata: Metadata = { title: "New game" };

export default async function NewGamePage({
  params,
}: PageProps<"/groups/[groupId]/games/new">) {
  if (!(await isAdmin())) redirect("/login");
  const group = (await getGroup((await params).groupId)) ?? notFound();
  return (
    <GameForm
      groupId={group._id}
      aliases={group.aliases}
      knownNames={await getPlayerNames(group._id)}
      defaultTitle={formatDate(new Date())}
    />
  );
}
