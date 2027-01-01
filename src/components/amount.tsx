import { signedMoney } from "@/lib/poker";

/** Winnings in green, losses in red. The sign carries it without colour. */
export const resultColor = (cents: number) =>
  cents > 0 ? "text-win" : cents < 0 ? "text-loss" : "text-muted";

export function Amount({ cents }: { cents: number }) {
  return <span className={resultColor(cents)}>{signedMoney(cents)}</span>;
}
