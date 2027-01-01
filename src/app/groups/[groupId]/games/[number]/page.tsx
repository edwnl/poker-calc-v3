import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton, ShareButton } from "@/components/game-buttons";
import { Transfers } from "@/components/transfers";
import { isAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { getGame } from "@/lib/db";
import { money, net, settle, signedMoney, sum } from "@/lib/poker";

type Props = PageProps<"/groups/[groupId]/games/[number]">;

async function load(params: Props["params"]) {
  const { groupId, number } = await params;
  return (await getGame(groupId, Number(number))) ?? notFound();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const game = await load(params);
  return { title: `#${game.number} ${game.title}` };
}

export default async function GamePage({ params }: Props) {
  const game = await load(params);
  const players = [...game.players].sort((a, b) => net(b) - net(a));
  const transfers = settle(players);
  const title = `#${game.number} ${game.title}`;
  const shareText = [
    title,
    ...transfers.map((t) => `${t.from} pays ${t.to} ${money(t.amount)}`),
  ].join("\n");

  return (
    <>
      <div className="mb-8 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold break-words">{game.title}</h1>
          <p className="mt-1 text-sm text-muted">
            #{game.number} · {formatDate(game.createdAt)}
          </p>
        </div>
        <ShareButton title={title} text={shareText} />
      </div>

      <h2 className="mb-3 text-sm text-muted">Payouts</h2>
      <Transfers transfers={transfers} />

      <h2 className="mt-10 mb-1 text-sm text-muted">Results</h2>
      <table className="w-full text-sm tabular-nums">
        <thead className="text-xs text-muted">
          <tr className="border-b border-line">
            <th className="py-2 text-left font-normal">Player</th>
            <th className="py-2 text-right font-normal">In</th>
            <th className="py-2 text-right font-normal">Out</th>
            <th className="py-2 text-right font-normal">Net</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {players.map((player) => (
            <tr key={player.name}>
              <td className="w-full max-w-0">
                <Link
                  href={`/groups/${game.groupId}/players/${encodeURIComponent(player.name)}`}
                  className="block truncate py-3 hover:underline"
                >
                  {player.name}
                </Link>
              </td>
              <td className="pl-3 text-right text-muted">
                {money(player.buyIn)}
              </td>
              <td className="pl-3 text-right text-muted">
                {money(player.cashOut)}
              </td>
              <td className="pl-3 text-right font-medium">
                {signedMoney(net(player))}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-line text-muted">
          <tr>
            <td className="py-3">Total</td>
            <td className="pl-3 text-right">
              {money(sum(players.map((p) => p.buyIn)))}
            </td>
            <td className="pl-3 text-right">
              {money(sum(players.map((p) => p.cashOut)))}
            </td>
            <td />
          </tr>
        </tfoot>
      </table>

      {(await isAdmin()) && (
        <div className="mt-10 flex justify-end gap-2">
          <Link
            href={`/groups/${game.groupId}/games/${game.number}/edit`}
            className="btn"
          >
            Edit
          </Link>
          <DeleteButton groupId={game.groupId} number={game.number} />
        </div>
      )}
    </>
  );
}
