import { ArrowRight } from "lucide-react";
import { money, net, type Player, settle, sum } from "@/lib/poker";
import { Amount } from "./amount";

/** Who pays whom, next to everyone's result. Takes merged players. */
export function Settlement({
  players,
  onPlayer,
}: {
  players: Player[];
  onPlayer?: (name: string) => void;
}) {
  const transfers = settle(players);
  return (
    <div className="grid items-start gap-8 md:grid-cols-2">
      <section>
        <h3 className="mb-2 text-xs text-muted">Payouts</h3>
        {transfers.length ? (
          <ul className="rounded-xl border border-line px-4 text-sm">
            {transfers.map(({ from, to, amount }) => (
              <li
                key={`${from}>${to}`}
                className="flex h-10 items-center gap-2 border-b border-line last:border-0"
              >
                <span className="truncate">{from}</span>
                <ArrowRight
                  size={14}
                  aria-label="pays"
                  className="shrink-0 text-muted"
                />
                <span className="truncate">{to}</span>
                <span className="ml-auto pl-2 font-medium tabular-nums">
                  {money(amount)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">All square</p>
        )}
      </section>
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
              <td className="pl-3 text-right font-medium">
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
    </div>
  );
}
