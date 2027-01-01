"use client";

import { ChevronDown, Plus } from "lucide-react";
import { type KeyboardEvent, useId, useState } from "react";
import { nameKey } from "@/lib/poker";

type Option = { name: string; isNew?: boolean };

/** A dropdown of players that filters as you type, and can add a new one. */
export function PlayerPicker({
  name,
  unmatched,
  players,
  others,
  onPick,
}: {
  name: string;
  unmatched: boolean;
  players: string[];
  others: string[]; // from other groups
  onPick: (name: string, isNew: boolean) => void;
}) {
  const id = useId();
  const [text, setText] = useState<string | null>(null); // null when closed
  const [active, setActive] = useState(0);

  const query = text === null || text === name ? "" : nameKey(text);
  const search = (names: string[]) =>
    names.filter((n) => nameKey(n).includes(query)).map((n) => ({ name: n }));
  const typed = (text ?? "").trim();
  const exact = [...players, ...others].find(
    (n) => nameKey(n) === nameKey(typed),
  );
  const own = search(players);
  const options: Option[] = [
    ...own,
    ...search(others),
    ...(typed && !exact ? [{ name: typed, isNew: true }] : []),
  ];

  function open(value: string) {
    setText(value);
    setActive(0);
  }

  function pick(option?: Option) {
    setText(null);
    if (option) onPick(option.name, Boolean(option.isNew));
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (text === null) return open(name);
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = (active + step + options.length) % (options.length || 1);
      setActive(next);
      document.getElementById(`${id}-${next}`)?.scrollIntoView({
        block: "nearest",
      });
    } else if (event.key === "Enter") {
      event.preventDefault();
      pick(options[active]);
    } else if (event.key === "Escape") {
      setText(null);
    }
  }

  return (
    <div className="relative min-w-0">
      <input
        role="combobox"
        aria-label="Player"
        aria-expanded={text !== null}
        aria-controls={id}
        aria-activedescendant={text === null ? undefined : `${id}-${active}`}
        aria-invalid={unmatched}
        placeholder="Player"
        autoComplete="off"
        maxLength={100}
        value={text ?? name}
        onFocus={(event) => {
          open(name);
          event.target.select();
        }}
        onClick={() => text === null && open(name)}
        onChange={(event) => open(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => {
          // Typing a known name in full is as good as picking it.
          if (exact && exact !== name) onPick(exact, false);
          setText(null);
        }}
        className="field h-9 truncate pr-7 pl-2.5 aria-invalid:border-warn sm:pr-8 sm:pl-3"
      />
      <ChevronDown
        size={14}
        className="pointer-events-none absolute inset-y-0 right-2 my-auto text-muted sm:right-3"
      />
      {text !== null && options.length > 0 && (
        <div
          id={id}
          role="listbox"
          className="absolute top-full left-0 z-20 mt-1 max-h-64 w-60 animate-pop overflow-y-auto overscroll-contain rounded-xl border border-line bg-bg p-1 shadow-xl"
        >
          {options.map((option, i) => (
            <div key={`${option.name}${option.isNew ? "+" : ""}`}>
              {i === own.length && !option.isNew && (
                <p className="px-2.5 pt-2 pb-1 text-xs text-muted">
                  Other groups
                </p>
              )}
              <button
                type="button"
                role="option"
                id={`${id}-${i}`}
                aria-selected={i === active}
                tabIndex={-1}
                // Keeps focus in the field, so it doesn't close first.
                onPointerDown={(event) => event.preventDefault()}
                onPointerMove={() => setActive(i)}
                onClick={() => pick(option)}
                className={`flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm ${
                  i === active ? "bg-soft" : ""
                }`}
              >
                {option.isNew && <Plus size={14} className="shrink-0" />}
                <span className="truncate">
                  {option.isNew ? `Add “${option.name}”` : option.name}
                </span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
