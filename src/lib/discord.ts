import { money, nameKey, type Player, requests } from "./poker.ts";

type Contact = { discord?: string; beem?: string; payid?: boolean };

export function discordGroup() {
  const { DISCORD_TOKEN, DISCORD_PLAYERS, DISCORD_GROUP_ID } = process.env;
  return DISCORD_TOKEN && DISCORD_PLAYERS ? DISCORD_GROUP_ID : undefined;
}

function contacts(raw: string) {
  const data = JSON.parse(raw);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw Error();
  const roster = new Map<string, Contact>();
  const ids = new Set<string>();
  const handles = new Set<string>();
  for (const [name, profile] of Object.entries(
    data as Record<string, Contact>,
  )) {
    const key = nameKey(name);
    if (
      !key ||
      roster.has(key) ||
      !profile ||
      typeof profile !== "object" ||
      Array.isArray(profile)
    )
      throw Error();
    const { discord, beem, payid } = profile;
    if (payid !== undefined && typeof payid !== "boolean") throw Error();
    if (discord !== undefined) {
      if (
        typeof discord !== "string" ||
        !/^\d{17,20}$/.test(discord) ||
        ids.has(discord)
      )
        throw Error();
      ids.add(discord);
    }
    if (beem !== undefined) {
      if (
        payid ||
        typeof beem !== "string" ||
        !/^[a-zA-Z0-9_.-]{1,40}$/.test(beem) ||
        handles.has(nameKey(beem))
      )
        throw Error();
      handles.add(nameKey(beem));
    }
    roster.set(key, profile);
  }
  return roster;
}

// Use the same rounded cent amounts and payer assignments as the payout dialog.
function drafts(raw: string, players: Player[], number: number) {
  const roster = contacts(raw);
  return requests(players).map(({ to, total, transfers }) => {
    const winner = roster.get(nameKey(to));
    const lines = [`**Game #${number} · Collect ${money(total)}**`];
    const handles: string[] = [];
    let cents = 0;
    for (const { from, amount } of transfers) {
      const payer = roster.get(nameKey(from));
      const handle = !winner?.payid && payer?.beem;
      if (handle) {
        handles.push(handle);
        cents += amount;
      }
      const method = handle
        ? `@${handle}`
        : winner?.payid || payer?.payid
          ? "PayID"
          : "manual";
      const label = from.replace(/[^\p{L}\p{N} .'-]/gu, "");
      if (!label.trim()) throw Error();
      lines.push(`${label} (${method}) — ${money(amount)}`);
    }
    const components = [];
    if (handles.length) {
      const url = `https://www.beem.com.au/split?amount=${cents}&description=Poker%20%23${number}&handle=${handles.join(",")}`;
      if (url.length > 512) throw Error();
      lines.push(
        "Beem defaults to equal shares. Set yourself to $0, enter the amounts above and check everyone before swiping. This split may be outside GG.",
      );
      components.push({
        type: 1,
        components: [
          {
            type: 2,
            style: 5,
            label: `Open Beem split · ${money(cents)}`,
            url,
          },
        ],
      });
    }
    const content = lines.join("\n");
    if (content.length > 2000) throw Error();
    return {
      to,
      id: winner?.discord,
      message: { content, components, allowed_mentions: { parse: [] } },
    };
  });
}

export async function notifyWinners(game: {
  groupId: string;
  number: number;
  players: Player[];
}) {
  if (!game.groupId || game.groupId !== discordGroup())
    return ["No messages sent. Check the configured Discord group."];
  let messages: ReturnType<typeof drafts>;
  try {
    messages = drafts(
      process.env.DISCORD_PLAYERS ?? "",
      game.players,
      game.number,
    );
  } catch {
    return [
      "No messages sent. Check the player mapping, names and message length.",
    ];
  }
  if (!messages.length) return ["All square. No messages needed."];
  const signal = AbortSignal.timeout(10000);
  async function post(path: string, body: unknown) {
    const response = await fetch(`https://discord.com/api/v10/${path}`, {
      method: "POST",
      redirect: "error",
      signal,
      headers: {
        Authorization: `Bot ${process.env.DISCORD_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw Error();
    return response.json();
  }
  const results: string[] = [];
  for (const { to, id, message } of messages) {
    if (!id) {
      results.push(`${to} — skipped (no Discord ID)`);
      continue;
    }
    try {
      const channel = await post("users/@me/channels", { recipient_id: id });
      if (typeof channel.id !== "string" || !/^\d+$/.test(channel.id))
        throw Error();
      await post(`channels/${channel.id}/messages`, message);
      results.push(`${to} — sent`);
    } catch {
      results.push(`${to} — delivery unconfirmed`);
    }
  }
  return results;
}
