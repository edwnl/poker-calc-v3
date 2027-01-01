"use client";

import { Search } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { openPopup } from "@/lib/navigation";
import { type Game, mergePlayers, money, net, sum } from "@/lib/poker";
import { Amount } from "./amount";
import { useApp } from "./app";
import { PageHeader } from "./page-header";
import { usePages } from "./pages";

const PAGE_SIZE = 30;

function matches(game: Game, query: string) {
  return (
    query === String(game.number) ||
    query === `#${game.number}` ||
    [game.title, ...game.players.map((p) => p.name)].some((text) =>
      text.toLowerCase().includes(query),
    )
  );
}

export function Games() {
  const { admin, archive, group, scopeGames } = useApp();
  const [search, setSearch] = useState("");
  const [showArchive, setShowArchive] = useState(false);
  const archived = archive.filter((g) => !group || g.groupId === group.id);
  const archiveOpen = admin && showArchive;
  const query = useDeferredValue(search.trim().toLowerCase());
  const found = (archiveOpen ? archived : scopeGames)
    .filter((game) => matches(game, query))
    .reverse();
  return (
    <div className="animate-fade">
      <PageHeader
        title={archiveOpen ? "Archive" : "Games"}
        description={
          archiveOpen
            ? "Deleted games, which don't count towards standings"
            : `Every game played ${group ? `in ${group.name}` : "in every group"}`
        }
      >
        <div className="flex w-full gap-2 sm:w-auto">
          <label className="relative block flex-1 sm:w-72">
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
          {admin && (
            <button
              type="button"
              aria-pressed={archiveOpen}
              onClick={() => setShowArchive(!showArchive)}
              className="btn aria-pressed:bg-soft"
            >
              Archive ({archived.length})
            </button>
          )}
        </div>
      </PageHeader>
      {found.length ? (
        <GameTable key={`${archiveOpen} ${query}`} games={found} />
      ) : (
        <p className="py-24 text-center text-muted">No games found</p>
      )}
    </div>
  );
}

/** Newest first. */
function GameTable({ games }: { games: Game[] }) {
  const { group, groups } = useApp();
  const { shown, pager } = usePages(games, PAGE_SIZE);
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
