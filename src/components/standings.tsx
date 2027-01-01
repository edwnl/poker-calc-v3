"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { useState } from "react";
import { openPopup } from "@/lib/navigation";
import { MIN_GAMES, type PlayerStats } from "@/lib/poker";
import { Amount, Average } from "./amount";
import { useApp } from "./app";
import { Sparkline } from "./chart";
import { PageHeader } from "./page-header";
import { usePages } from "./pages";

/** Enough for everyone in a group to fit on one page. */
const PAGE_SIZE = 50;

const GAME_FILTERS = [5, 10, 20, 50];

const SORTABLE = [
  { key: "average", label: "Average" },
  { key: "total", label: "P&L" },
] as const;

type Sort = { key: (typeof SORTABLE)[number]["key"]; down: boolean };

/** Players without an average go last, whichever way it is sorted. */
function compare(a: PlayerStats, b: PlayerStats, { key, down }: Sort) {
  const [first, second] = [a[key], b[key]];
  if (first === null || second === null) {
    return Number(first === null) - Number(second === null);
  }
  return down ? second - first : first - second;
}

export function Standings() {
  const { players, group } = useApp();
  const [sort, setSort] = useState<Sort>({ key: "total", down: true });
  const [minGames, setMinGames] = useState(0);
  const sorted = players
    .filter((player) => player.games >= minGames)
    .sort((a, b) => compare(a, b, sort));
  const { shown, pager, toFirstPage } = usePages(sorted, PAGE_SIZE);
  const Arrow = sort.down ? ArrowDown : ArrowUp;

  function sortBy(key: Sort["key"]) {
    setSort({ key, down: sort.key === key ? !sort.down : true });
    toFirstPage();
  }

  return (
    <div className="animate-fade">
      <PageHeader
        title="Standings"
        description={`Profit and loss ${group ? `within group “${group.name}”` : "across every group"}`}
      >
        <select
          aria-label="Minimum games"
          value={minGames}
          onChange={(event) => {
            setMinGames(Number(event.target.value));
            toFirstPage();
          }}
          className="field w-32 shrink-0"
        >
          <option value={0}>All players</option>
          {GAME_FILTERS.map((games) => (
            <option key={games} value={games}>
              {games}+ games
            </option>
          ))}
        </select>
      </PageHeader>
      {sorted.length ? (
        <table className="w-full table-fixed text-sm tabular-nums">
          <colgroup>
            <col className="w-6 sm:w-10" />
            <col className="sm:w-36" />
            <col className="w-10 sm:w-auto" />
            <col className="w-11 sm:w-16" />
            <col className="w-17 sm:w-24" />
            <col className="w-22 sm:w-28" />
          </colgroup>
          <thead className="text-xs text-muted">
            <tr className="border-b border-line">
              <th className="py-1.5 text-left font-normal">#</th>
              <th className="text-left font-normal">Player</th>
              <th>
                <span className="sr-only">Trend</span>
              </th>
              <th className="text-right font-normal">Games</th>
              {SORTABLE.map(({ key, label }) => {
                const active = sort.key === key;
                return (
                  <th
                    key={key}
                    aria-sort={
                      active ? (sort.down ? "descending" : "ascending") : "none"
                    }
                    className="font-normal"
                  >
                    <button
                      type="button"
                      onClick={() => sortBy(key)}
                      className={`ml-auto flex items-center gap-0.5 py-1.5 hover:text-fg ${active ? "text-fg" : ""}`}
                    >
                      {active && <Arrow size={12} />}
                      {label}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((player) => (
              <tr
                key={player.name}
                onClick={() => openPopup("player", player.name)}
                className="h-9 cursor-pointer border-b border-line transition-colors duration-100 hover:bg-soft"
              >
                <td className="text-muted">{player.rank}</td>
                <td>
                  <button
                    type="button"
                    className="block max-w-full truncate font-medium"
                  >
                    {player.name}
                  </button>
                </td>
                <td className="pl-1.5 sm:pl-0">
                  {player.games < MIN_GAMES ? (
                    <span className="text-muted opacity-60">-</span>
                  ) : (
                    <Sparkline
                      totals={player.history.map((entry) => entry.total)}
                    />
                  )}
                </td>
                <td className="text-right text-muted">{player.games}</td>
                <td className="text-right whitespace-nowrap opacity-60">
                  <Average cents={player.average} />
                </td>
                <td className="text-right font-semibold whitespace-nowrap">
                  <Amount cents={player.total} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="py-24 text-center text-muted">
          {players.length
            ? `Nobody has played ${minGames} games`
            : "No games yet"}
        </p>
      )}
      {pager}
    </div>
  );
}
