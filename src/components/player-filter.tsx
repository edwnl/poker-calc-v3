"use client";

import { Plus, Search, X } from "lucide-react";
import { useRef } from "react";
import { useMenu } from "@/lib/use-menu";

export function PlayerFilter({
  names,
  matches,
  search,
  onSearch,
  onChange,
}: {
  names: string[];
  matches: string[];
  search: string;
  onSearch: (value: string) => void;
  onChange: (names: string[]) => void;
}) {
  const { open, setOpen, ref } = useMenu();
  const input = useRef<HTMLInputElement>(null);
  function add(name: string) {
    onChange([...names, name]);
    input.current?.focus();
    setOpen(false);
  }

  return (
    <div className="min-w-0 flex-1 max-[440px]:flex-none">
      <div ref={ref} className="relative">
        <Search
          size={16}
          className="pointer-events-none absolute top-3 left-3 text-muted"
        />
        <input
          type="search"
          ref={input}
          aria-label="Search players"
          placeholder={names.length ? "Add player" : "Search players"}
          className="field pl-9"
          value={search}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            onSearch(event.target.value);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              open &&
              matches.length &&
              !event.nativeEvent.isComposing
            )
              add(matches[0]);
          }}
        />
        {open && (
          <div className="absolute top-full left-0 z-20 mt-1 max-h-56 w-full min-w-52 overflow-y-auto rounded-xl border border-line bg-bg p-1 shadow-xl">
            {matches.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => add(name)}
                className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-sm hover:bg-soft focus-visible:bg-soft"
              >
                <span className="truncate">{name}</span>
                <Plus size={16} className="shrink-0 text-muted" />
              </button>
            ))}
            {!matches.length && (
              <p className="px-3 py-2 text-sm text-muted">No more matches</p>
            )}
          </div>
        )}
      </div>
      {names.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {names.map((name) => (
            <button
              key={name}
              type="button"
              aria-label={`Remove ${name}`}
              onClick={() => onChange(names.filter((n) => n !== name))}
              className="flex min-h-9 max-w-full items-center gap-2 rounded-full bg-soft px-3 text-xs font-medium"
            >
              <span className="truncate">{name}</span>
              <X size={14} className="shrink-0" />
            </button>
          ))}
          <button
            type="button"
            onClick={() => onChange([])}
            className="min-h-9 px-2 text-xs text-muted hover:text-fg"
          >
            Clear all
          </button>
        </div>
      )}
    </div>
  );
}
