"use client";

import { ChevronDown } from "lucide-react";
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
        className="btn max-[440px]:w-full gap-1 px-2 text-xs sm:px-3 sm:text-sm"
      >
        Min games: {value || "Any"}
        <ChevronDown
          size={14}
          className={`text-muted transition-transform duration-150 ${open ? "rotate-180" : ""}`}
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
