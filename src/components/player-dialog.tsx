"use client";

import { type FormEvent, useState, useTransition } from "react";
import { renamePlayer } from "@/app/actions";
import { closePopup, openPopup } from "@/lib/navigation";
import {
  count,
  type Entry,
  money,
  nameKey,
  type PlayerStats,
  percent,
} from "@/lib/poker";
import { Amount } from "./amount";
import { useApp } from "./app";
import { ResultChart } from "./chart";
import { Dialog } from "./dialog";
import { usePages } from "./pages";

const PAGE_SIZE = 30;

export function PlayerDialog({ player }: { player: PlayerStats }) {
  const { admin, group, players, lifetime } = useApp();
  const overall = lifetime.find(
    (p) => nameKey(p.name) === nameKey(player.name),
  );
  const stats = [
    {
      label: "Average per game",
      value: <Amount cents={Math.round(player.average)} />,
    },
    { label: "Win rate", value: percent(player.winRate) },
    { label: "Best game", value: <Amount cents={player.best} /> },
    { label: "Worst game", value: <Amount cents={player.worst} /> },
    { label: "Total buy-ins", value: money(player.buyIn) },
    { label: "Return on buy-ins", value: percent(player.roi) },
    ...(group && overall
      ? [
          { label: "Lifetime P&L", value: <Amount cents={overall.total} /> },
          { label: "Lifetime games", value: overall.games },
        ]
      : []),
  ];
  return (
    <Dialog
      title={player.name}
      subtitle={group?.name ?? "Lifetime"}
      onClose={closePopup}
    >
      <div className="grid gap-8 md:grid-cols-2">
        <div>
          <ResultChart
            history={player.history}
            summary={`${count(player.games, "game")} · Rank ${player.rank} of ${players.length}`}
          />
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 text-sm tabular-nums">
            {stats.map(({ label, value }) => (
              <div key={label}>
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          {admin && <RenameForm name={player.name} />}
        </div>
        <History history={player.history} />
      </div>
    </Dialog>
  );
}

/** Renames the player in the open group, or everywhere in the lifetime view. */
function RenameForm({ name }: { name: string }) {
  const { group, players } = useApp();
  const [value, setValue] = useState(name);
  const [pending, startTransition] = useTransition();
  const unchanged = !value.trim() || value.trim() === name;
  const existing = players.find(
    (p) => p.name !== name && nameKey(p.name) === nameKey(value),
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      const result = await renamePlayer(
        name,
        existing?.name ?? value,
        group?.id,
      );
      if ("name" in result && result.name) openPopup("player", result.name);
    });
  }

  return (
    <form onSubmit={submit} className="mt-6 border-t border-line pt-4">
      <div className="flex gap-2">
        <input
          aria-label="Player name"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          maxLength={100}
          className="field"
        />
        <button type="submit" disabled={unchanged || pending} className="btn">
          {existing ? "Merge" : "Rename"}
        </button>
      </div>
      <p className="mt-2 text-xs text-muted">
        {existing
          ? `Combines ${name} and ${existing.name} into one player `
          : "Changes the name "}
        {group ? `within group “${group.name}”.` : "in every group."}
      </p>
    </form>
  );
}

function History({ history }: { history: Entry[] }) {
  const { shown, pager } = usePages([...history].reverse(), PAGE_SIZE);
  return (
    <div>
      <table className="w-full text-sm tabular-nums">
        <thead className="text-xs text-muted">
          <tr className="border-b border-line">
            <th className="pb-1.5 text-left font-normal">Game</th>
            <th className="pb-1.5 text-right font-normal">Result</th>
            <th className="pb-1.5 text-right font-normal">Total</th>
          </tr>
        </thead>
        <tbody>
          {shown.map(({ game, net, total }) => (
            <tr key={game.id} className="h-8 border-b border-line">
              <td className="w-full max-w-0">
                <button
                  type="button"
                  onClick={() => openPopup("game", game.id)}
                  className="block max-w-full truncate hover:underline"
                >
                  <span className="mr-2 text-muted">{game.number}</span>
                  {game.title}
                </button>
              </td>
              <td className="pl-3 text-right whitespace-nowrap">
                <Amount cents={net} />
              </td>
              <td className="pl-3 text-right whitespace-nowrap text-muted">
                {money(total)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {pager}
    </div>
  );
}
