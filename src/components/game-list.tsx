"use client";

import Link from "next/link";
import { useState } from "react";

type Game = {
  number: number;
  title: string;
  date: string;
  pot: string;
  players: string[];
};

export function GameList({ base, games }: { base: string; games: Game[] }) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const found = games.filter(
    (game) =>
      `#${game.number}` === query ||
      String(game.number) === query ||
      [game.title, ...game.players].some((text) =>
        text.toLowerCase().includes(query),
      ),
  );
  return (
    <>
      <input
        type="search"
        aria-label="Search games"
        placeholder="Player, title or number"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        className="field"
      />
      <ul className="mt-2 divide-y divide-line">
        {found.map((game) => (
          <li key={game.number}>
            <Link
              href={`${base}/${game.number}`}
              className="flex items-center gap-3 py-3 hover:bg-soft"
            >
              <span className="w-8 shrink-0 text-sm text-muted tabular-nums">
                #{game.number}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{game.title}</span>
                <span className="text-xs text-muted">
                  {game.date} · {game.players.length} players
                </span>
              </span>
              <span className="shrink-0 tabular-nums">{game.pot}</span>
            </Link>
          </li>
        ))}
      </ul>
      {!found.length && (
        <p className="py-16 text-center text-muted">No games found</p>
      )}
    </>
  );
}
