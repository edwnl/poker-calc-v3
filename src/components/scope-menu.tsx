"use client";

import { Check, ChevronDown } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { saveGroup } from "@/app/actions";
import { count, type Game, type Group, standings } from "@/lib/poker";
import { LIFETIME, useApp } from "./app";

const describe = (games: Game[]) =>
  games.length
    ? `${count(games.length, "game")} · ${count(standings(games).length, "player")} · Updated ${games.at(-1)?.date}`
    : "No games yet";

/** Switches between groups and the lifetime view. */
export function ScopeMenu({ onPick }: { onPick: (id: string) => void }) {
  const { groups, games, group, admin } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      const outside = !ref.current?.contains(event.target as Node);
      const escaped = event instanceof KeyboardEvent && event.key === "Escape";
      if (escaped || (outside && event.type === "pointerdown")) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  function pick(id: string) {
    setOpen(false);
    onPick(id);
  }

  const options = [
    ...groups.map(({ id, name }) => ({
      id,
      name,
      games: games.filter((game) => game.groupId === id),
    })),
    { id: LIFETIME, name: "Lifetime", games },
  ];

  return (
    <div ref={ref} className="relative -ml-2 min-w-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-12 max-w-full items-center gap-1.5 rounded-lg px-2 text-lg font-semibold"
      >
        <span className="truncate">{group?.name ?? "Lifetime"}</span>
        <ChevronDown
          size={18}
          className={`shrink-0 text-muted transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="absolute top-full left-0 z-20 w-80 max-w-[calc(100vw-2rem)] origin-top-left animate-pop rounded-xl border border-line bg-bg p-1.5 shadow-xl">
          <ul className="max-h-[60dvh] overflow-y-auto">
            {options.map((option) => (
              <li key={option.id}>
                <button
                  type="button"
                  onClick={() => pick(option.id)}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-soft"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {option.name}
                    </span>
                    <span className="block truncate text-xs text-muted">
                      {describe(option.games)}
                    </span>
                  </span>
                  {option.id === (group?.id ?? LIFETIME) && <Check size={16} />}
                </button>
              </li>
            ))}
          </ul>
          {admin && (
            <div className="mt-1.5 space-y-1.5 border-t border-line p-1.5 pt-3">
              {group && <GroupForm key={group.name} group={group} />}
              <GroupForm onSaved={pick} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Adds a group, or renames the one it is given. */
function GroupForm(props: { group?: Group; onSaved?: (id: string) => void }) {
  const { group, onSaved } = props;
  const [name, setName] = useState(group?.name ?? "");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    const result = await saveGroup({ id: group?.id, name });
    setPending(false);
    if (result.error === undefined) onSaved?.(result.id);
  }

  return (
    <form onSubmit={submit} className="flex gap-1.5">
      <input
        aria-label={group ? "Group name" : "New group name"}
        placeholder="New group"
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={100}
        required
        className="field h-9"
      />
      <button
        type="submit"
        disabled={pending || !name.trim() || name === group?.name}
        className="btn h-9 w-20 shrink-0"
      >
        {group ? "Rename" : "Add"}
      </button>
    </form>
  );
}
