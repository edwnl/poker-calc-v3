import type { ReactNode } from "react";
import { money, net, type Player, requests, sum } from "@/lib/poker";
import { Amount } from "./amount";

/** Everyone's result, then who requests what. Takes merged players. */
export function Settlement({
  players,
  onPlayer,
  progress,
  payout,
}: {
  players: Player[];
  onPlayer?: (name: string) => void;
  progress?: ReactNode;
  payout?: (name: string, amount: number) => ReactNode;
}) {
  const groups = requests(players);
  return (
    <div className="grid items-start gap-8 md:grid-cols-2">
      <table className="w-full text-sm tabular-nums">
        <thead className="text-xs text-muted">
          <tr className="border-b border-line">
            <th className="pb-2 text-left font-normal">Results</th>
            <th className="pb-2 text-right font-normal">In</th>
            <th className="pb-2 text-right font-normal">Out</th>
            <th className="pb-2 text-right font-normal">Net</th>
          </tr>
        </thead>
        <tbody>
          {players.map((player) => (
            <tr key={player.name} className="h-8 border-b border-line">
              <td className="w-full max-w-0 truncate">
                {onPlayer ? (
                  <button
                    type="button"
                    onClick={() => onPlayer(player.name)}
                    className="block max-w-full truncate hover:underline"
                  >
                    {player.name}
                  </button>
                ) : (
                  player.name
                )}
              </td>
              <td className="pl-3 text-right text-muted">
                {money(player.buyIn)}
              </td>
              <td className="pl-3 text-right text-muted">
                {money(player.cashOut)}
              </td>
              <td className="pl-3 text-right font-medium whitespace-nowrap">
                <Amount cents={net(player)} />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="text-muted">
          <tr className="h-8">
            <td>Total</td>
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
      <section className="min-w-0">
        <h3 className="mb-2 text-xs text-muted">Payouts</h3>
        {progress}
        <div className="space-y-3 text-sm">
          {groups.map(({ to, total, transfers }) => (
            <div key={to} className="rounded-xl border border-line px-4 py-1">
              <p className="flex h-9 items-center justify-between gap-3 font-medium">
                <span className="truncate">{to} requests</span>
                <span className="tabular-nums">{money(total)}</span>
              </p>
              <ul>
                {transfers.map(({ from, amount }) => (
                  <li
                    key={from}
                    className="flex h-8 items-center justify-between gap-3 border-t border-line text-muted"
                  >
                    <span className="truncate">from {from}</span>
                    <span className="text-fg tabular-nums">
                      {money(amount)}
                    </span>
                  </li>
                ))}
              </ul>
              {payout?.(to, total)}
            </div>
          ))}
          {!groups.length && <p className="text-muted">All square</p>}
        </div>
      </section>
    </div>
  );
}
