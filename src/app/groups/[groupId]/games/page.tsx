import type { Metadata } from "next";
import { GameList } from "@/components/game-list";
import { formatDate } from "@/lib/dates";
import { getGames } from "@/lib/db";
import { money, sum } from "@/lib/poker";

export const metadata: Metadata = { title: "Games" };

export default async function GamesPage({
  params,
}: PageProps<"/groups/[groupId]/games">) {
  const { groupId } = await params;
  const games = await getGames(groupId);
  return (
    <GameList
      base={`/groups/${groupId}/games`}
      games={games.map((game) => ({
        number: game.number,
        title: game.title,
        date: formatDate(game.createdAt),
        pot: money(sum(game.players.map((p) => p.buyIn))),
        players: game.players.map((p) => p.name),
      }))}
    />
  );
}
