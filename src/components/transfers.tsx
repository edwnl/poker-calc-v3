import { ArrowRight } from "lucide-react";
import { money, type Transfer } from "@/lib/poker";

/** Who pays whom. */
export function Transfers({ transfers }: { transfers: Transfer[] }) {
  if (!transfers.length) return <p className="text-muted">All square</p>;
  return (
    <ul className="divide-y divide-line rounded-2xl border border-line px-4">
      {transfers.map(({ from, to, amount }) => (
        <li key={`${from}>${to}`} className="flex items-center gap-2 py-3">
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
  );
}
