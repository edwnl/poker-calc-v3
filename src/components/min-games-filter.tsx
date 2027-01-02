"use client";

import { ChevronDown, SlidersHorizontal } from "lucide-react";
import type { FormEvent } from "react";
import { useMenu } from "@/lib/use-menu";

const PRESETS = [0, 5, 10, 20, 50];

/** Hides players with fewer games. Takes a preset or any number. */
export function MinGamesFilter({
  value,
  onChange,
}: {
  value: number; // 0 shows everyone
  onChange: (value: number) => void;
}) {
  const { open, setOpen, ref } = useMenu();

  function submit(event: FormEvent) {
    event.preventDefault();
    setOpen(false);
  }

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        aria-label={`Minimum games played: ${value || "Any"}`}
        className="btn gap-1 px-3 text-sm"
      >
        <SlidersHorizontal size={16} className="sm:hidden" />
        {value > 0 && <span className="text-xs sm:hidden">{value}+</span>}
        <span className="hidden sm:inline">Min games: {value || "Any"}</span>
        <ChevronDown
          size={14}
          className={`hidden text-muted transition-transform duration-150 sm:block ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <form
          onSubmit={submit}
          className="absolute top-full right-0 z-20 mt-1 w-64 origin-top-right animate-pop rounded-xl border border-line bg-bg p-3 shadow-xl"
        >
          <label className="block text-xs text-muted">
            Minimum games played
            <input
              inputMode="numeric"
              autoComplete="off"
              placeholder="Any number"
              value={value || ""}
              onChange={(event) =>
                onChange(
                  Number(event.target.value.replace(/\D/g, "").slice(0, 4)),
                )
              }
              className="field mt-1 text-fg"
            />
          </label>
          <div className="mt-2 grid grid-cols-5 gap-1">
            {PRESETS.map((games) => (
              <button
                key={games}
                type="button"
                aria-pressed={games === value}
                onClick={() => {
                  onChange(games);
                  setOpen(false);
                }}
                className="h-10 rounded-lg text-xs text-muted hover:bg-soft hover:text-fg aria-pressed:bg-soft aria-pressed:font-medium aria-pressed:text-fg"
              >
                {games ? `${games}+` : "All"}
              </button>
            ))}
          </div>
        </form>
      )}
    </div>
  );
}
