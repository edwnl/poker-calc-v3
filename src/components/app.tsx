"use client";

import { Menu, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { navigate } from "@/lib/navigation";
import {
  type Game,
  type Group,
  type PlayerStats,
  standings,
} from "@/lib/poker";
import { remember } from "@/lib/remember";
import { useMenu } from "@/lib/use-menu";
import { AdminDialog } from "./admin";
import { Calculator } from "./calculator";
import { FlowPage } from "./flow";
import { GameDialog } from "./game-dialog";
import { Games } from "./games";
import { Link } from "./link";
import { PlayerDialog } from "./player-dialog";
import { ScopeMenu } from "./scope-menu";
import { Standings } from "./standings";
import { ThemeButton } from "./theme-button";

export const LIFETIME = "lifetime";
export type Backup = "off" | "ok" | "failing";

type Props = {
  groups: Group[];
  games: Game[];
  archive: Game[]; // empty unless admin
  admin: boolean;
  backup: Backup;
  remembered?: string;
  today: { date: string; day: string };
};

type AppState = Omit<Props, "remembered"> & {
  /** The open group, or nothing in the lifetime view. */
  group?: Group;
  scopeGames: Game[];
  players: PlayerStats[];
  lifetime: PlayerStats[];
  openAdmin: () => void;
};

const AppContext = createContext<AppState | null>(null);

export function useApp() {
  const state = useContext(AppContext);
  if (!state) throw new Error("useApp needs <App>");
  return state;
}

// /, /lifetime or /groups/:id, then an optional tab
const ROUTE =
  /^\/(?:(lifetime)|groups\/([^/]+))?(?:\/(games|flow|calculator))?$/;

const TABS = [
  { label: "Standings", path: "" },
  { label: "Games", path: "/games" },
  { label: "Flow", path: "/flow" },
  { label: "Calculator", path: "/calculator" },
];

export function App({ remembered, ...props }: Props) {
  const { groups, games, archive } = props;
  const params = useSearchParams();
  const router = useRouter();
  const route = ROUTE.exec(usePathname());
  const [home, setHome] = useState(remembered);
  const [showAdmin, setShowAdmin] = useState(false);
  const { open, setOpen, ref } = useMenu();

  // Home opens the last group picked, or else the one that played last.
  const known = (id?: string) =>
    id === LIFETIME || groups.some((group) => group.id === id);
  const scope =
    route?.[1] ??
    route?.[2] ??
    (known(home) ? home : (groups[0]?.id ?? LIFETIME));
  const tab = route?.[3] ?? "";
  const group = groups.find((g) => g.id === scope);
  const base = group ? `/groups/${group.id}` : `/${LIFETIME}`;

  const lifetime = useMemo(() => standings(games), [games]);
  const scopeGames = useMemo(
    () =>
      scope === LIFETIME ? games : games.filter((g) => g.groupId === scope),
    [games, scope],
  );
  const players = useMemo(() => standings(scopeGames), [scopeGames]);

  // Picks up games added elsewhere when someone comes back to the tab.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [router]);

  function pickScope(id: string) {
    remember("group", id);
    setHome(id);
    const path = id === LIFETIME ? `/${LIFETIME}` : `/groups/${id}`;
    navigate(tab ? `${path}/${tab}` : path);
  }

  const found = route && known(scope);
  const player = players.find((p) => p.name === params.get("player"));
  const game = [...games, ...archive].find((g) => g.id === params.get("game"));
  const editing = games.find((g) => g.id === params.get("edit"));
  const title = game
    ? `#${game.number} ${game.title}`
    : (player?.name ?? group?.name ?? "Lifetime");

  return (
    <AppContext
      value={{
        ...props,
        group,
        scopeGames,
        players,
        lifetime,
        openAdmin: () => setShowAdmin(true),
      }}
    >
      <title>{`${title} · Poker`}</title>
      <header className="sticky top-0 z-30 bg-bg pt-2">
        <div className="mx-auto flex max-w-4xl items-center gap-x-6 px-6 sm:h-14">
          <ScopeMenu onPick={pickScope} />
          <div ref={ref} className="relative ml-auto shrink-0 sm:flex-1">
            <button
              type="button"
              aria-label="Navigation menu"
              aria-expanded={open}
              aria-controls="site-menu"
              onClick={() => setOpen(!open)}
              className="-mr-2 grid size-11 place-items-center rounded-lg hover:bg-soft sm:hidden"
            >
              {open ? <X size={22} /> : <Menu size={22} />}
            </button>
            <div
              id="site-menu"
              className={`${open ? "flex" : "hidden"} flex-col text-sm max-sm:absolute max-sm:top-full max-sm:right-0 max-sm:mt-1 max-sm:w-56 max-sm:animate-pop max-sm:rounded-xl max-sm:border max-sm:border-line max-sm:bg-bg max-sm:p-2 max-sm:shadow-xl sm:flex sm:flex-row sm:items-center`}
            >
              <nav className="flex flex-col gap-1 sm:flex-row">
                {TABS.map(({ label, path }) => {
                  const active = found && path === (tab && `/${tab}`);
                  return (
                    <Link
                      key={label}
                      href={base + path}
                      onClick={() => setOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={`rounded-lg px-3 py-3 sm:py-1.5 ${
                        active
                          ? "bg-soft font-medium"
                          : "text-muted hover:text-fg"
                      }`}
                    >
                      {label}
                    </Link>
                  );
                })}
              </nav>
              <div className="flex flex-row-reverse items-center justify-between gap-1 max-sm:mt-2 max-sm:border-t max-sm:border-line max-sm:pt-2 sm:ml-auto sm:flex-row">
                <ThemeButton />
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setShowAdmin(true);
                  }}
                  className={`rounded-lg px-3 py-3 text-left hover:text-fg max-sm:flex-1 sm:px-2 sm:py-1.5 ${
                    props.admin ? "font-medium" : "text-muted"
                  }`}
                >
                  Admin
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 pt-4 pb-12 sm:pt-6">
        {!found && <p className="py-24 text-center text-muted">Nothing here</p>}
        {found && tab === "" && <Standings key={scope} />}
        {found && tab === "games" && <Games key={scope} />}
        {found && tab === "flow" && <FlowPage key={scope} />}
        {/* Stays mounted, so half-entered games survive a look around. */}
        <div hidden={!found || tab !== "calculator" || Boolean(editing)}>
          <Calculator />
        </div>
        {tab === "calculator" && editing && (
          <Calculator key={editing.id} game={editing} />
        )}
      </main>

      {player && <PlayerDialog key={player.name} player={player} />}
      {game && <GameDialog key={`${game.id}-${props.admin}`} game={game} />}
      {showAdmin && <AdminDialog onClose={() => setShowAdmin(false)} />}
    </AppContext>
  );
}
