// Pure poker maths. All amounts are in cents.

export type Player = { name: string; buyIn: number; cashOut: number };
export type Alias = { pokerNowName: string; playerName: string };
export type Transfer = { from: string; to: string; amount: number };
export type Account = {
  nicknames: string[]; // newest first
  buyIn: number;
  cashOut: number;
};

export type Group = { id: string; name: string; aliases: Alias[] };
export type Game = {
  id: string;
  groupId: string;
  number: number;
  title: string;
  date: string; // to show
  day: string; // to edit, as yyyy-mm-dd
  time: string; // Sydney HH:mm
  playedAt: string; // Full instant for lossless edits
  links: string[]; // PokerNow
  players: Player[];
};
/** One game from one player's point of view. */
export type Entry = {
  game: Game;
  net: number;
  buyIn: number;
  total: number; // running total after this game
};

export const net = (p: Player) => p.cashOut - p.buyIn;

export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Names with the same key are the same person. */
export const nameKey = (name: string) =>
  name.trim().replace(/\s+/g, " ").toLowerCase();

const findName = (name: string, names: string[]) =>
  names.find((n) => nameKey(n) === nameKey(name));

/** Adds up rows that belong to the same player, biggest winner first. */
export function mergePlayers(rows: Player[], knownNames: string[] = []) {
  const players = new Map<string, Player>();
  for (const row of rows) {
    const key = nameKey(row.name);
    const player = players.get(key);
    if (player) {
      player.buyIn += row.buyIn;
      player.cashOut += row.cashOut;
    } else {
      const name = findName(row.name, knownNames) ?? row.name.trim();
      players.set(key, { ...row, name });
    }
  }
  return [...players.values()].sort((a, b) => net(b) - net(a));
}

/** Who pays whom: the biggest loser pays the biggest winner until all square. */
export function settle(players: Player[]): Transfer[] {
  const balances = players.map((p) => ({
    name: p.name,
    left: Math.round(net(p)),
  }));
  const winners = balances
    .filter((b) => b.left > 0)
    .sort((a, b) => b.left - a.left);
  const losers = balances
    .filter((b) => b.left < 0)
    .sort((a, b) => a.left - b.left);

  // Half cents can leave a stray cent after rounding. The top winner absorbs it.
  if (winners[0]) winners[0].left -= sum(balances.map((b) => b.left));

  const transfers: Transfer[] = [];
  for (let w = 0, l = 0; w < winners.length && l < losers.length; ) {
    const amount = Math.min(winners[w].left, -losers[l].left);
    if (amount > 0) {
      transfers.push({ from: losers[l].name, to: winners[w].name, amount });
    }
    winners[w].left -= amount;
    losers[l].left += amount;
    if (winners[w].left <= 0) w++;
    if (losers[l].left >= 0) l++;
  }
  return transfers;
}

/** The same payments, grouped by who asks for them. */
export function requests(players: Player[]) {
  const groups = new Map<string, Transfer[]>();
  for (const transfer of settle(players)) {
    groups.set(transfer.to, [...(groups.get(transfer.to) ?? []), transfer]);
  }
  return [...groups].map(([to, transfers]) => ({
    to,
    transfers,
    total: sum(transfers.map((t) => t.amount)),
  }));
}

/**
 * Adds up the payouts of every game between each pair of players. Those who
 * moved the least money are grouped together when there are too many.
 */
export function moneyFlow(games: Game[], maxPlayers: number) {
  const names = new Map<string, string>(); // the latest spelling
  const moved = new Map<string, number>();
  const payouts = games.flatMap((game) => settle(mergePlayers(game.players)));
  for (const { from, to, amount } of payouts) {
    for (const name of [from, to]) {
      names.set(nameKey(name), name);
      moved.set(nameKey(name), (moved.get(nameKey(name)) ?? 0) + amount);
    }
  }
  const ranked = [...moved].sort((a, b) => b[1] - a[1]).map(([key]) => key);
  const grouped = new Set(
    ranked.length > maxPlayers + 1 ? ranked.slice(maxPlayers) : [],
  );
  const others = `${grouped.size} others`;
  const label = (name: string) =>
    grouped.has(nameKey(name)) ? others : (names.get(nameKey(name)) ?? name);

  const pairs = new Map<string, Transfer>();
  const paid = new Map<string, number>();
  const received = new Map<string, number>();
  for (const payout of payouts) {
    const [from, to] = [label(payout.from), label(payout.to)];
    const { amount } = payout;
    const key = JSON.stringify([from, to]);
    pairs.set(key, {
      from,
      to,
      amount: (pairs.get(key)?.amount ?? 0) + amount,
    });
    paid.set(from, (paid.get(from) ?? 0) + amount);
    received.set(to, (received.get(to) ?? 0) + amount);
  }

  const rank = (totals: Map<string, number>) =>
    [...totals]
      .map(([name, total]) => ({ name, total }))
      .sort(
        (a, b) =>
          Number(a.name === others) - Number(b.name === others) ||
          b.total - a.total,
      );
  return {
    paid: rank(paid),
    received: rank(received),
    transfers: [...pairs.values()],
  };
}

export type Flow = ReturnType<typeof moneyFlow>;

/** Ranks every player with their stats. Takes games oldest first. */
export function standings(games: Game[]) {
  const players = new Map<string, { name: string; history: Entry[] }>();
  for (const game of games) {
    for (const player of game.players) {
      const key = nameKey(player.name);
      const history = players.get(key)?.history ?? [];
      history.push({
        game,
        net: net(player),
        buyIn: player.buyIn,
        total: (history.at(-1)?.total ?? 0) + net(player),
      });
      players.set(key, { name: player.name, history });
    }
  }
  return [...players.values()]
    .map(({ name, history }) => {
      const results = history.map((entry) => entry.net);
      const total = sum(results);
      const buyIn = sum(history.map((entry) => entry.buyIn));
      return {
        name,
        history,
        total,
        buyIn,
        games: history.length,
        average: total / history.length,
        winRate: results.filter((r) => r > 0).length / history.length,
        roi: buyIn ? total / buyIn : 0,
        best: Math.max(...results),
        worst: Math.min(...results),
      };
    })
    .sort((a, b) => b.total - a.total)
    .map((player, i) => ({ ...player, rank: i + 1 }));
}

export type PlayerStats = ReturnType<typeof standings>[number];

/** Finds the player a PokerNow account belongs to. Remembered matches win. */
export function matchPlayer(
  nicknames: string[],
  aliases: Alias[],
  knownNames: string[],
) {
  for (const nickname of nicknames) {
    const alias = aliases.find(
      (a) => nameKey(a.pokerNowName) === nameKey(nickname),
    );
    if (alias) return alias.playerName;
  }
  for (const nickname of nicknames) {
    const known = findName(nickname, knownNames);
    if (known) return known;
  }
}

type Details = Pick<Game, "title" | "date" | "links" | "players"> & {
  group: string;
};

/** Says in words what an edit changed. */
export function describeChanges(before: Details, after: Details) {
  const changes: string[] = [];
  const compare = (label: string, from: string, to: string) => {
    if (from !== to) changes.push(`${label}: ${from} → ${to}`);
  };
  compare("Title", before.title, after.title);
  compare("Group", before.group, after.group);
  compare("Date", before.date, after.date);
  if (before.links.join() !== after.links.join()) {
    changes.push("PokerNow link changed");
  }

  const without = (from: Player[], other: Player[]) =>
    from.filter(
      (p) =>
        !findName(
          p.name,
          other.map((o) => o.name),
        ),
    );
  const added = without(after.players, before.players);
  for (const player of without(before.players, after.players)) {
    const same = added.findIndex(
      (p) => p.buyIn === player.buyIn && p.cashOut === player.cashOut,
    );
    if (same >= 0) {
      changes.push(`${player.name} → ${added.splice(same, 1)[0].name}`);
    } else {
      changes.push(`Removed ${player.name}`);
    }
  }
  for (const { name, buyIn, cashOut } of added) {
    changes.push(`Added ${name}: ${money(buyIn)} in, ${money(cashOut)} out`);
  }
  for (const player of after.players) {
    const old = before.players.find(
      (p) => nameKey(p.name) === nameKey(player.name),
    );
    if (!old) continue;
    compare("Name", old.name, player.name);
    compare(`${player.name} in`, money(old.buyIn), money(player.buyIn));
    compare(`${player.name} out`, money(old.cashOut), money(player.cashOut));
  }
  return changes;
}

const aud = new Intl.NumberFormat("en-AU", {
  style: "currency",
  currency: "AUD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 3, // one old game has half cents
});

export const money = (cents: number) =>
  `${cents < 0 ? "−" : ""}${aud.format(Math.abs(cents) / 100)}`;

export const signedMoney = (cents: number) =>
  `${cents > 0 ? "+" : ""}${money(cents)}`;

export const percent = (ratio: number) => `${Math.round(ratio * 100)}%`;

export const count = (n: number, noun: string) =>
  `${n} ${noun}${n === 1 ? "" : "s"}`;

/** Whole or half cents, so sums stay exact. */
export const isAmount = (cents: unknown): cents is number =>
  typeof cents === "number" &&
  cents >= 0 &&
  cents <= 1e9 &&
  Number.isInteger(cents * 2);

/** Cents from typed dollars. Blank is 0 and anything unreadable is null. */
export function parseMoney(text: string) {
  const clean = text.replace(/[$,\s]/g, "");
  if (!clean) return 0;
  if (!/^(\d+(\.\d{0,3})?|\.\d{1,3})$/.test(clean)) return null;
  const cents = Math.round(Number(clean) * 1000) / 10;
  return isAmount(cents) ? cents : null;
}
