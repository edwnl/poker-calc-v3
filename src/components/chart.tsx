"use client";

import { type PointerEvent, type ReactNode, useState } from "react";
import { type Entry, signedMoney } from "@/lib/poker";
import { Amount, resultColor } from "./amount";

/** Places running totals in a 100 by 100 box, starting from zero. */
function plot(totals: number[]) {
  const values = [0, ...totals];
  const high = Math.max(...values);
  const low = Math.min(...values);
  const x = (i: number) => (i / Math.max(values.length - 1, 1)) * 100;
  const y = (value: number) => ((high - value) / (high - low || 1)) * 100;
  const path = values.map((v, i) => `${i ? "L" : "M"}${x(i)} ${y(v)}`).join("");
  return { x, y, path, high, low };
}

/** Axis labels in whole dollars. */
const axisLabel = (cents: number) =>
  signedMoney(Math.round(cents / 100) * 100).replace(".00", "");

const LINE = {
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  vectorEffect: "non-scaling-stroke",
} as const;

/** Green above $0 and red below. Each half shows only its part of the line. */
function ResultLine({ totals, width }: { totals: number[]; width: number }) {
  const { y, path, high, low } = plot(totals);
  const zero = y(0);
  const half = (top: number, height: number, color: string) => (
    // The wider box leaves room for the thickness of the line.
    <svg
      x={-10}
      y={top}
      width={120}
      height={height}
      viewBox={`-10 ${top} 120 ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className={color}
    >
      <path d={path} strokeWidth={width} {...LINE} />
    </svg>
  );
  if (low === 0 && high > 0) return half(-20, 140, "text-win");
  if (high === 0) return half(-20, 140, "text-loss");
  return (
    <>
      {half(-20, zero + 20, "text-win")}
      {half(zero, 120 - zero, "text-loss")}
    </>
  );
}

/** The shape of a player's running total, small enough for a table row. */
export function Sparkline({ totals }: { totals: number[] }) {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="block h-5 w-full max-w-40 overflow-visible"
    >
      <ResultLine totals={totals} width={1.5} />
    </svg>
  );
}

/** A player's running total. Point at a game, or use the arrow keys, to see it. */
export function ResultChart({
  history,
  summary,
}: {
  history: Entry[];
  summary: ReactNode;
}) {
  const [active, setActive] = useState<number | null>(null);
  const totals = history.map((entry) => entry.total);
  const { x, y, high, low } = plot(totals);
  const index = active ?? history.length - 1;
  const point = history[index];
  const zero = y(0);
  const color = resultColor(point.total);

  function track(event: PointerEvent<HTMLElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / box.width;
    const nearest = Math.round(ratio * history.length) - 1;
    setActive(Math.min(Math.max(nearest, 0), history.length - 1));
  }

  return (
    <div>
      <p className="text-3xl font-semibold tracking-tight">
        <Amount cents={point.total} />
      </p>
      <p className="mt-1 truncate text-sm text-muted">
        {active === null ? (
          summary
        ) : (
          <>
            #{point.game.number} {point.game.title} ·{" "}
            <Amount cents={point.net} />
          </>
        )}
      </p>
      <div className="relative mt-6 mr-14 mb-2 h-36 sm:h-44">
        {/* High and low are hidden where they would touch the zero label. */}
        {[
          { value: high, show: zero > 12 },
          { value: 0, show: true },
          { value: low, show: zero < 88 },
        ]
          .filter((line) => line.show)
          .map((line) => (
            <div
              key={line.value}
              className="absolute inset-x-0 border-t border-line"
              style={{ top: `${y(line.value)}%` }}
            >
              <span className="absolute left-full -translate-y-1/2 pl-3 text-[11px] whitespace-nowrap text-muted">
                {axisLabel(line.value)}
              </span>
            </div>
          ))}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute inset-0 size-full animate-reveal overflow-visible"
        >
          <ResultLine totals={totals} width={2} />
        </svg>
        {active !== null && (
          <div
            className="absolute inset-y-0 w-px bg-muted"
            style={{ left: `${x(index + 1)}%` }}
          />
        )}
        <div
          className={`absolute size-2.5 -translate-1/2 rounded-full bg-current ring-2 ring-bg ${color}`}
          style={{ left: `${x(index + 1)}%`, top: `${y(point.total)}%` }}
        />
        <input
          type="range"
          aria-label="Game"
          aria-valuetext={`Game ${point.game.number}, total ${signedMoney(point.total)}`}
          min={0}
          max={history.length - 1}
          value={index}
          onChange={(event) => setActive(Number(event.target.value))}
          onPointerMove={track}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          className="absolute inset-0 size-full cursor-crosshair touch-pan-y opacity-0"
        />
      </div>
    </div>
  );
}
