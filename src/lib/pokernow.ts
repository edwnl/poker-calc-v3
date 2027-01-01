import { type Account, sum } from "./poker.ts";

const LINK =
  /^(?:https?:\/\/)?(?:www\.)?pokernow\.(?:com|club)\/games\/([\w-]{1,100})/i;

/** Chips are usually cents. Buy-ins this small can only be whole dollars. */
const SMALLEST_CENT_BUY_IN = 500;

type Session = {
  names: string[];
  buyInSum: number;
  buyOutSum: number;
  inGame: number;
  nitEscrow?: number;
};

export function parseLedger(data: { playersInfos: Record<string, Session> }) {
  const accounts: Account[] = Object.values(data.playersInfos).map((p) => ({
    nicknames: [...new Set(p.names.map((name) => name.trim()))],
    buyIn: p.buyInSum,
    cashOut: p.buyOutSum + p.inGame + (p.nitEscrow ?? 0),
  }));
  const valid = accounts.every(
    (a) =>
      a.nicknames[0] &&
      Number.isSafeInteger(a.buyIn) &&
      Number.isSafeInteger(a.cashOut),
  );
  if (!accounts.length || !valid || !sum(accounts.map((a) => a.buyIn))) {
    throw new Error("Empty or unreadable ledger");
  }
  const buyIns = accounts.map((a) => a.buyIn).filter(Boolean);
  return { accounts, inCents: Math.min(...buyIns) >= SMALLEST_CENT_BUY_IN };
}

export async function fetchLedger(link: string) {
  const id = LINK.exec(link.trim())?.[1];
  if (!id) return { error: "That isn't a PokerNow game link." };
  try {
    const response = await fetch(
      `https://www.pokernow.com/games/${id}/players_sessions`,
      {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok) throw new Error(`PokerNow returned ${response.status}`);
    return { id, ...parseLedger(await response.json()) };
  } catch (error) {
    console.error("PokerNow import failed:", error);
    return { error: "Couldn't read that game from PokerNow." };
  }
}
