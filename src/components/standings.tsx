"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { type ReactNode, useState } from "react";
import { openPopup } from "@/lib/navigation";
import { money, type PlayerStats, percent } from "@/lib/poker";
import { Amount } from "./amount";
import { useApp } from "./app";
import { Sparkline } from "./chart";
import { usePages } from "./pages";

/** Enough for everyone in a group to fit on one page. */
const PAGE_SIZE = 50;

type Column = {
  key: "games" | "winRate" | "average" | "best" | "worst" | "buyIn" | "total";
  label: string;
  show?: string; // narrow screens only have room for the essentials
  render: (player: PlayerStats) => ReactNode;
};

const COLUMNS: Column[] = [
  { key: "games", label: "Games", render: (p) => p.games },
  {
    key: "winRate",
    label: "Win rate",
    show: "hidden sm:table-cell",
    render: (p) => percent(p.winRate),
  },
  {
    key: "average",
    label: "Average",
    render: (p) => <Amount cents={Math.round(p.average)} />,
  },
  {
    key: "best",
    label: "Best",
    show: "hidden lg:table-cell",
    render: (p) => <Amount cents={p.best} />,
  },
  {
    key: "worst",
    label: "Worst",
    show: "hidden lg:table-cell",
    render: (p) => <Amount cents={p.worst} />,
  },
  {
    key: "buyIn",
    label: "Buy-ins",
    show: "hidden md:table-cell",
    render: (p) => <span className="text-muted">{money(p.buyIn)}</span>,
  },
  {
    key: "total",
    label: "Total",
    render: (p) => (
      <span className="font-medium">
        <Amount cents={p.total} />
      </span>
    ),
  },
];

export function Standings() {
  const { players } = useApp();
  const [sort, setSort] = useState<{ key: Column["key"]; down: boolean }>({
    key: "total",
    down: true,
  });
  const sorted = [...players].sort(
    (a, b) => (sort.down ? 1 : -1) * (b[sort.key] - a[sort.key]),
  );
  const { shown, pager } = usePages(sorted, PAGE_SIZE);

  if (!players.length) {
    return <p className="py-24 text-center text-muted">No games yet</p>;
  }
  return (
    <div className="animate-fade">
      <table className="w-full text-sm tabular-nums">
        <thead className="text-xs text-muted">
          <tr className="border-b border-line">
            <th className="py-1.5 pr-3 text-left font-normal">#</th>
            <th className="text-left font-normal">Player</th>
            <th className="hidden w-32 font-normal lg:table-cell">
              <span className="sr-only">Trend</span>
            </th>
            {COLUMNS.map(({ key, label, show = "" }) => {
              const active = sort.key === key;
              const Arrow = sort.down ? ArrowDown : ArrowUp;
              return (
                <th
                  key={key}
                  aria-sort={
                    active ? (sort.down ? "descending" : "ascending") : "none"
                  }
                  className={`pl-3 font-normal sm:pl-6 ${show}`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSort({ key, down: active ? !sort.down : true })
                    }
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
              <td className="pr-3 text-muted">{player.rank}</td>
              <td className="w-full max-w-0 lg:w-auto lg:max-w-48">
                <button
                  type="button"
                  className="block max-w-full truncate font-medium"
                >
                  {player.name}
                </button>
              </td>
              <td className="hidden lg:table-cell">
                <Sparkline totals={player.history.map((e) => e.total)} />
              </td>
              {COLUMNS.map(({ key, show = "", render }) => (
                <td
                  key={key}
                  className={`pl-3 text-right whitespace-nowrap sm:pl-6 ${show}`}
                >
                  {render(player)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {pager}
    </div>
  );
}
