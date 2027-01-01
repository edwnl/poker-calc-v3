"use client";

import { type PointerEvent, useState } from "react";
import { signedMoney } from "@/lib/poker";

type Point = { number: number; title: string; net: number; total: number };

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

export function Sparkline({ totals }: { totals: number[] }) {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="h-6 w-16 shrink-0 overflow-visible text-muted sm:w-28"
    >
      <path d={plot(totals).path} strokeWidth={1.5} {...LINE} />
    </svg>
  );
}

/** A player's running total. Point at a game, or use the arrow keys, to see it. */
export function ResultChart({
  history,
  summary,
}: {
  history: Point[];
  summary: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const { x, y, path, high, low } = plot(history.map((p) => p.total));
  const index = active ?? history.length - 1;
  const point = history[index];
  const zero = y(0);

  function track(event: PointerEvent<HTMLElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / box.width;
    const nearest = Math.round(ratio * history.length) - 1;
    setActive(Math.min(Math.max(nearest, 0), history.length - 1));
  }

  return (
    <div>
      <p className="text-4xl font-semibold tracking-tight">
        {signedMoney(point.total)}
      </p>
      <p className="mt-1 truncate text-sm text-muted">
        {active === null
          ? summary
          : `#${point.number} ${point.title} · ${signedMoney(point.net)}`}
      </p>
      <div className="relative mt-8 mr-14 h-44">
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
              <span className="absolute left-full -translate-y-1/2 pl-3 whitespace-nowrap text-[11px] text-muted">
                {axisLabel(line.value)}
              </span>
            </div>
          ))}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute inset-0 size-full overflow-visible"
        >
          <path d={path} strokeWidth={2} {...LINE} />
        </svg>
        {active !== null && (
          <div
            className="absolute inset-y-0 w-px bg-muted"
            style={{ left: `${x(index + 1)}%` }}
          />
        )}
        <div
          className="absolute size-2.5 -translate-1/2 rounded-full bg-fg ring-2 ring-bg"
          style={{ left: `${x(index + 1)}%`, top: `${y(point.total)}%` }}
        />
        <input
          type="range"
          aria-label="Game"
          aria-valuetext={`Game ${point.number}, total ${signedMoney(point.total)}`}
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
