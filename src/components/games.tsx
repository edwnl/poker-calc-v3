"use client";

import { Search, SlidersHorizontal } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { openPopup } from "@/lib/navigation";
import {
  count,
  type Game,
  mergePlayers,
  money,
  nameKey,
  net,
  standings,
  sum,
} from "@/lib/poker";
import { useMenu } from "@/lib/use-menu";
import { Amount } from "./amount";
import { useApp } from "./app";
import { PageHeader } from "./page-header";
import { usePages } from "./pages";

function matches(game: Game, query: string) {
  return (
    query === String(game.number) ||
    query === `#${game.number}` ||
    [game.title, ...game.players.map((p) => p.name)].some((text) =>
      text.toLowerCase().includes(query),
    )
  );
}

const PERIODS = [
  { value: "", label: "Any date" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "custom", label: "Custom dates" },
];

const daysBefore = (day: string, days: number) =>
  new Date(Date.parse(day) - days * 86_400_000).toISOString().slice(0, 10);

export function Games() {
  const { admin, archive, group, scopeGames, today } = useApp();
  const [search, setSearch] = useState("");
  const [player, setPlayer] = useState("");
  const [period, setPeriod] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showArchive, setShowArchive] = useState(false);
  const { ref, open, setOpen } = useMenu();
  const archived = archive.filter((g) => !group || g.groupId === group.id);
  const archiveOpen = admin && showArchive;
  const names = standings([...scopeGames, ...archived])
    .map(({ name }) => name)
    .sort();

  const query = useDeferredValue(search.trim().toLowerCase());
  const custom = period === "custom";
  const first = custom ? from : period && daysBefore(today.day, Number(period));
  const last = custom ? to : "";
  const found = (archiveOpen ? archived : scopeGames)
    .filter(
      (game) =>
        matches(game, query) &&
        (!player ||
          game.players.some((p) => nameKey(p.name) === nameKey(player))) &&
        (!first || game.day >= first) &&
        (!last || game.day <= last),
    )
    .reverse();
  const filtered = Boolean(search || player || period);
  const activeFilters = [player, period, archiveOpen].filter(Boolean).length;
  const archiveButton = admin && (
    <button
      type="button"
      aria-pressed={archiveOpen}
      onClick={() => {
        setShowArchive(!showArchive);
        setOpen(false);
      }}
      className="btn shrink-0 aria-pressed:bg-soft"
    >
      {archiveOpen ? "Back to games" : `Archive (${archived.length})`}
    </button>
  );

  function clear() {
    setSearch("");
    setPlayer("");
    setPeriod("");
    setFrom("");
    setTo("");
  }

  return (
    <div className="animate-fade">
      <PageHeader
        title={archiveOpen ? "Archive" : "Games"}
        description={`${archiveOpen ? "Deleted games" : "Games played"} ${
          group ? `within group “${group.name}”` : "across every group"
        }`}
      >
        {admin && <div className="hidden sm:block">{archiveButton}</div>}
      </PageHeader>

      <div className="mb-3 flex gap-2 sm:flex-wrap">
        <label className="relative block min-w-0 flex-1 sm:w-56 sm:flex-none">
          <Search
            size={16}
            className="pointer-events-none absolute inset-y-0 left-3 my-auto text-muted"
          />
          <input
            type="search"
            aria-label="Search games"
            placeholder="Player, title or number"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="field pl-9"
          />
        </label>
        <div ref={ref} className="relative shrink-0 sm:contents">
          <button
            type="button"
            className="btn gap-1 px-3 sm:hidden"
            aria-label="Game filters"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <SlidersHorizontal size={16} />
            {activeFilters > 0 && (
              <span className="text-xs">{activeFilters}</span>
            )}
          </button>
          <div
            className={`${open ? "flex" : "hidden"} absolute top-full right-0 z-20 mt-1 w-64 flex-col gap-2 rounded-xl border border-line bg-bg p-3 shadow-xl sm:contents`}
          >
            <span className="text-xs text-muted sm:hidden">
              Player and date
            </span>
            <select
              aria-label="Player"
              value={player}
              onChange={(event) => setPlayer(event.target.value)}
              className="field sm:w-40"
            >
              <option value="">All players</option>
              {names.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <select
              aria-label="Date"
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
              className="field sm:w-36"
            >
              {PERIODS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {custom && (
              <>
                <span className="text-xs text-muted sm:hidden">From</span>
                <input
                  type="date"
                  aria-label="From"
                  value={from}
                  max={to || undefined}
                  onChange={(event) => setFrom(event.target.value)}
                  className="field animate-fade sm:w-36"
                />
                <span className="text-xs text-muted sm:hidden">To</span>
                <input
                  type="date"
                  aria-label="To"
                  value={to}
                  min={from || undefined}
                  onChange={(event) => setTo(event.target.value)}
                  className="field animate-fade sm:w-36"
                />
              </>
            )}
            {admin && <div className="sm:hidden">{archiveButton}</div>}
            {filtered && (
              <p className="col-span-2 flex items-center gap-3 px-1 text-sm text-muted">
                {count(found.length, "game")}
                <button
                  type="button"
                  onClick={clear}
                  className="font-medium text-fg underline underline-offset-2"
                >
                  Clear
                </button>
              </p>
            )}
            <button
              type="button"
              className="btn btn-primary sm:hidden"
              onClick={() => setOpen(false)}
            >
              Done
            </button>
          </div>
        </div>
      </div>

      {found.length ? (
        <GameTable
          filterKey={[archiveOpen, query, player, first, last].join()}
          games={found}
        />
      ) : (
        <p className="py-24 text-center text-muted">No games found</p>
      )}
    </div>
  );
}

/** Newest first. */
function GameTable({ games, filterKey }: { games: Game[]; filterKey: string }) {
  const { group, groups } = useApp();
  const { shown, pager } = usePages(games, filterKey);
  return (
    <>
      <table className="w-full text-sm tabular-nums">
        <thead className="text-xs text-muted">
          <tr className="border-b border-line">
            <th className="py-1.5 pr-3 text-left font-normal">#</th>
            <th className="text-left font-normal">Title</th>
            {!group && (
              <th className="hidden pl-6 text-left font-normal sm:table-cell">
                Group
              </th>
            )}
            <th className="hidden pl-6 text-left font-normal md:table-cell">
              Top winner
            </th>
            <th className="hidden pl-6 text-right font-normal sm:table-cell">
              Players
            </th>
            <th className="pl-3 text-right font-normal sm:pl-6">Date</th>
            <th className="pl-3 text-right font-normal sm:pl-6">Pot</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((game) => {
            const [winner] = mergePlayers(game.players);
            return (
              <tr
                key={game.id}
                onClick={() => openPopup("game", game.id)}
                className="h-9 cursor-pointer border-b border-line transition-colors duration-100 hover:bg-soft"
              >
                <td className="pr-3 text-muted">{game.number}</td>
                <td className="w-full max-w-0">
                  <button
                    type="button"
                    className="block max-w-full truncate font-medium"
                  >
                    {game.title}
                  </button>
                </td>
                {!group && (
                  <td className="hidden pl-6 whitespace-nowrap text-muted sm:table-cell">
                    {groups.find((g) => g.id === game.groupId)?.name}
                  </td>
                )}
                <td className="hidden pl-6 whitespace-nowrap md:table-cell">
                  {winner.name} <Amount cents={net(winner)} />
                </td>
                <td className="hidden pl-6 text-right text-muted sm:table-cell">
                  {game.players.length}
                </td>
                <td className="pl-3 text-right text-xs whitespace-nowrap text-muted sm:pl-6 sm:text-sm">
                  {game.date}
                  <span className="block text-xs">{game.time}</span>
                </td>
                <td className="pl-3 text-right whitespace-nowrap sm:pl-6">
                  {money(sum(game.players.map((p) => p.buyIn)))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {pager}
    </>
  );
}
