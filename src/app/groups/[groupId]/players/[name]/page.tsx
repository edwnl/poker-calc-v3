import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ResultChart } from "@/components/chart";
import { getGames } from "@/lib/db";
import { signedMoney, standings } from "@/lib/poker";

type Props = PageProps<"/groups/[groupId]/players/[name]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: decodeURIComponent((await params).name) };
}

export default async function PlayerPage({ params }: Props) {
  const { groupId, name } = await params;
  const players = standings(await getGames(groupId));
  const player = players.find((p) => p.name === decodeURIComponent(name));
  if (!player) notFound();
  const { history, rank } = player;
  const games = `${history.length} ${history.length === 1 ? "game" : "games"}`;
  return (
    <>
      <h1 className="mb-4 font-medium">{player.name}</h1>
      <ResultChart
        history={history}
        summary={`${games} · Rank ${rank} of ${players.length}`}
      />
      <table className="mt-10 w-full text-sm tabular-nums">
        <thead className="text-xs text-muted">
          <tr className="border-b border-line">
            <th className="py-2 text-left font-normal">Game</th>
            <th className="py-2 text-right font-normal">Result</th>
            <th className="w-28 py-2 text-right font-normal">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {[...history].reverse().map((game) => (
            <tr key={game.number}>
              <td className="w-full max-w-0">
                <Link
                  href={`/groups/${groupId}/games/${game.number}`}
                  className="block truncate py-3 hover:underline"
                >
                  <span className="mr-2 text-muted">#{game.number}</span>
                  {game.title}
                </Link>
              </td>
              <td className="pl-3 text-right whitespace-nowrap">
                {signedMoney(game.net)}
              </td>
              <td className="pl-3 text-right whitespace-nowrap text-muted">
                {signedMoney(game.total)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
