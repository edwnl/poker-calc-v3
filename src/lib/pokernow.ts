import { type Account, sum } from "./poker.ts";

const LINK = /pokernow\.(?:com|club)\/games\/([\w-]{1,100})/gi;

/** Every PokerNow game mentioned in a message. */
export function findLinks(text: string) {
  const ids = [...text.matchAll(LINK)].map((match) => match[1]);
  return [...new Set(ids)].map((id) => `https://www.pokernow.com/games/${id}`);
}

/**
 * PokerNow doesn't say whether a game counts in cents or whole dollars, but
 * buy-ins do: nobody buys in for under $5, or has to buy in for over $500.
 */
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
  const scale = Math.min(...buyIns) >= SMALLEST_CENT_BUY_IN ? 1 : 100;
  return accounts.map((account) => ({
    ...account,
    buyIn: account.buyIn * scale,
    cashOut: account.cashOut * scale,
  }));
}

/** Takes a link, or a whole message with one in it. */
export async function fetchLedger(text: string) {
  const [link] = findLinks(text);
  if (!link) return { error: "No PokerNow game link in there." };
  try {
    const response = await fetch(`${link}/players_sessions`, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`PokerNow returned ${response.status}`);
    return { link, accounts: parseLedger(await response.json()) };
  } catch (error) {
    console.error("PokerNow import failed:", error);
    return { error: "Couldn't read that game from PokerNow." };
  }
}
