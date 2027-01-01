"use client";

import { type PointerEvent, useMemo, useState } from "react";
import { type Flow, money, moneyFlow, sum } from "@/lib/poker";
import { useApp } from "./app";
import { PageHeader } from "./page-header";

/** Everyone past this many is grouped together, to keep the lines readable. */
const MAX_PLAYERS = 15;

const COLUMNS =
  "grid grid-cols-[7.5rem_1fr_7.5rem] sm:grid-cols-[10rem_1fr_10rem]";

// In pixels
const BARS_HEIGHT = 420;
const MIN_ROW = 22; // fits a label
const GAP = 6;

type Node = { name: string; total: number; top: number; bar: number };

/** What is highlighted: everything of one player, or a single line. */
type Focus = { player: string } | { from: string; to: string };

const dollars = (cents: number) =>
  money(Math.round(cents / 100) * 100).replace(".00", "");

/** Stacks one side's players, with bars as tall as their share of the money. */
function stack(totals: Flow["paid"], scale: number) {
  let y = 0;
  const nodes = totals.map(({ name, total }): Node => {
    const bar = total * scale;
    const row = Math.max(bar, MIN_ROW);
    const top = y + (row - bar) / 2;
    y += row + GAP;
    return { name, total, top, bar };
  });
  return { nodes, height: y - GAP };
}

function layOut({ paid, received, transfers }: Flow) {
  const scale = BARS_HEIGHT / sum(paid.map((p) => p.total));
  const left = stack(paid, scale);
  const right = stack(received, scale);
  const height = Math.max(left.height, right.height);

  // Lines leave and arrive in the order of the other side, so few of them cross.
  const leftEnd = new Map(left.nodes.map((n) => [n.name, n.top]));
  const rightEnd = new Map(right.nodes.map((n) => [n.name, n.top]));
  const lines = left.nodes.flatMap(({ name: from }) =>
    right.nodes.flatMap(({ name: to }) => {
      const transfer = transfers.find((t) => t.from === from && t.to === to);
      if (!transfer) return [];
      const size = transfer.amount * scale;
      const a = leftEnd.get(from) ?? 0;
      const b = rightEnd.get(to) ?? 0;
      leftEnd.set(from, a + size);
      rightEnd.set(to, b + size);
      const path = `M0 ${a}C50 ${a} 50 ${b} 100 ${b}V${b + size}C50 ${b + size} 50 ${a + size} 0 ${a + size}Z`;
      return [{ ...transfer, path }];
    }),
  );
  return { left: left.nodes, right: right.nodes, lines, height };
}

export function FlowPage() {
  const { group, scopeGames } = useApp();
  const flow = useMemo(() => moneyFlow(scopeGames, MAX_PLAYERS), [scopeGames]);
  return (
    <div className="animate-fade">
      <PageHeader
        title="Flow"
        description={`Who paid whom ${group ? `within group “${group.name}”` : "across every group"}, over every game`}
      />
      {flow.transfers.length ? (
        <Sankey flow={flow} />
      ) : (
        <p className="py-24 text-center text-muted">No games yet</p>
      )}
    </div>
  );
}

function Sankey({ flow }: { flow: Flow }) {
  const { left, right, lines, height } = useMemo(() => layOut(flow), [flow]);
  const [hovered, setHovered] = useState<Focus | null>(null);
  const [picked, setPicked] = useState<Focus | null>(null);
  const focus = hovered ?? picked;

  const isOn = (name: string, paying: boolean) => {
    if (!focus) return true;
    if (!("player" in focus)) {
      return name === (paying ? focus.from : focus.to);
    }
    const { player } = focus;
    return (
      name === player ||
      lines.some(({ from, to }) =>
        paying
          ? from === name && to === player
          : to === name && from === player,
      )
    );
  };

  /** Money the player received is green, and money they paid is red. */
  function lineStyle({ from, to }: { from: string; to: string }) {
    if (!focus) return "text-fg opacity-10";
    if ("player" in focus) {
      if (from === focus.player) return "text-loss opacity-50";
      if (to === focus.player) return "text-win opacity-50";
    } else if (from === focus.from && to === focus.to) {
      return "text-fg opacity-50";
    }
    return "text-fg opacity-5";
  }

  /** Mice highlight by pointing. Anything can highlight by pressing. */
  const highlight = (target: Focus) => ({
    onPointerEnter: (event: PointerEvent) =>
      event.pointerType === "mouse" && setHovered(target),
    onPointerLeave: () => setHovered(null),
    onClick: () =>
      setPicked(
        JSON.stringify(picked) === JSON.stringify(target) ? null : target,
      ),
  });

  function describe() {
    if (!focus) {
      const moved = money(sum(lines.map((line) => line.amount)));
      return `${moved} changed hands. Pick a player or a line for details.`;
    }
    if ("player" in focus) {
      const total = (nodes: Node[]) =>
        money(nodes.find((n) => n.name === focus.player)?.total ?? 0);
      return `${focus.player} paid ${total(left)} and received ${total(right)}`;
    }
    const line = lines.find((l) => l.from === focus.from && l.to === focus.to);
    return `${focus.from} paid ${focus.to} ${money(line?.amount ?? 0)}`;
  }

  const side = (nodes: Node[], paying: boolean) => (
    <div className="relative text-xs sm:text-sm">
      {nodes.map(({ name, total, top, bar }) => (
        <button
          key={name}
          type="button"
          aria-pressed={
            picked !== null && "player" in picked && picked.player === name
          }
          {...highlight({ player: name })}
          className={`absolute inset-x-0 flex items-center gap-1.5 ${
            paying ? "" : "flex-row-reverse"
          } ${isOn(name, paying) ? "" : "opacity-30"}`}
          style={{
            top: top + bar / 2 - Math.max(bar, MIN_ROW) / 2,
            height: Math.max(bar, MIN_ROW),
          }}
        >
          <span
            className={`flex min-w-0 flex-1 items-baseline gap-1.5 ${paying ? "justify-end" : ""}`}
          >
            <span className="truncate font-medium">{name}</span>
            <span className="text-xs text-muted tabular-nums">
              {dollars(total)}
            </span>
          </span>
          <span
            className={`w-1.5 shrink-0 rounded-sm ${paying ? "bg-loss" : "bg-win"}`}
            style={{ height: Math.max(bar, 1) }}
          />
        </button>
      ))}
    </div>
  );

  return (
    <>
      <p aria-live="polite" className="mb-4 min-h-10 text-sm sm:min-h-5">
        {describe()}
      </p>
      <div className={`${COLUMNS} mb-2 text-xs text-muted`}>
        <span className="pr-3 text-right">Paid</span>
        <span className="col-start-3 pl-3">Received</span>
      </div>
      <div className={COLUMNS} style={{ height }}>
        {side(left, true)}
        <svg
          viewBox={`0 0 100 ${height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="size-full animate-reveal"
        >
          {lines.map(({ from, to, path }) => (
            <path
              key={`${from}>${to}`}
              d={path}
              fill="currentColor"
              {...highlight({ from, to })}
              className={`cursor-pointer transition-opacity duration-150 ${lineStyle({ from, to })}`}
            />
          ))}
        </svg>
        {side(right, false)}
      </div>
    </>
  );
}
