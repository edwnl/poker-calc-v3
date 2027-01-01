"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { type ReactNode, useState } from "react";
import { openPopup } from "@/lib/navigation";
import type { PlayerStats } from "@/lib/poker";
import { Amount } from "./amount";
import { useApp } from "./app";
import { PageHeader } from "./page-header";
import { usePages } from "./pages";

/** Enough for everyone in a group to fit on one page. */
const PAGE_SIZE = 50;

type SortKey = "average" | "total";

const COLUMNS: {
  key: SortKey;
  label: string;
  width: string;
  render: (player: PlayerStats) => ReactNode;
}[] = [
  {
    key: "average",
    label: "Average",
    width: "w-20 sm:w-24",
    render: (p) => (
      <span className="opacity-60">
        <Amount cents={Math.round(p.average)} />
      </span>
    ),
  },
  {
    key: "total",
    label: "P&L",
    width: "w-22 sm:w-26",
    render: (p) => (
      <span className="font-semibold">
        <Amount cents={p.total} />
      </span>
    ),
  },
];

export function Standings() {
  const { players, group } = useApp();
  const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({
    key: "total",
    down: true,
  });
  const sorted = [...players].sort(
    (a, b) => (sort.down ? 1 : -1) * (b[sort.key] - a[sort.key]),
  );
  const { shown, pager, toFirstPage } = usePages(sorted, PAGE_SIZE);
  const half = Math.ceil(shown.length / 2);

  function sortBy(key: SortKey) {
    setSort({ key, down: sort.key === key ? !sort.down : true });
    toFirstPage();
  }

  return (
    <div className="animate-fade">
      <PageHeader
        title="Standings"
        description={`Profit and loss ${group ? `within group “${group.name}”` : "across every group"}`}
      />
      {players.length ? (
        // Two columns on desktop, so everyone is in view at once.
        <div className="grid items-start lg:grid-cols-2 lg:gap-x-12">
          <Table players={shown.slice(0, half)} sort={sort} onSort={sortBy} />
          <Table
            players={shown.slice(half)}
            sort={sort}
            onSort={sortBy}
            continued
          />
        </div>
      ) : (
        <p className="py-24 text-center text-muted">No games yet</p>
      )}
      {pager}
    </div>
  );
}

function Table({
  players,
  sort,
  onSort,
  continued = false,
}: {
  players: PlayerStats[];
  sort: { key: SortKey; down: boolean };
  onSort: (key: SortKey) => void;
  continued?: boolean; // follows straight on from the first on phones
}) {
  const Arrow = sort.down ? ArrowDown : ArrowUp;
  if (!players.length) return null;
  return (
    <table className="w-full table-fixed text-sm tabular-nums">
      <colgroup>
        <col className="w-8" />
        <col />
        <col className="w-12 sm:w-16" />
        {COLUMNS.map(({ key, width }) => (
          <col key={key} className={width} />
        ))}
      </colgroup>
      <thead
        className={`text-xs text-muted ${continued ? "max-lg:hidden" : ""}`}
      >
        <tr className="border-b border-line">
          <th className="py-1.5 text-left font-normal">#</th>
          <th className="text-left font-normal">Player</th>
          <th className="text-right font-normal">Games</th>
          {COLUMNS.map(({ key, label }) => {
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
                  onClick={() => onSort(key)}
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
        {players.map((player) => (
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
            <td className="text-right text-muted">{player.games}</td>
            {COLUMNS.map(({ key, render }) => (
              <td key={key} className="text-right whitespace-nowrap">
                {render(player)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
