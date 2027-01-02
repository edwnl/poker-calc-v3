"use client";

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
      <header className="sticky top-0 z-10 bg-bg">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-6 px-6 sm:h-14 sm:flex-nowrap">
          <ScopeMenu onPick={pickScope} />
          <nav className="order-last flex w-full justify-between gap-1 pb-2 text-xs min-[375px]:text-sm sm:order-none sm:w-auto sm:pb-0">
            {TABS.map(({ label, path }) => {
              const active = found && path === (tab && `/${tab}`);
              return (
                <Link
                  key={label}
                  href={base + path}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-lg px-1 py-2 min-[390px]:px-2 sm:px-3 sm:py-1.5 ${
                    active ? "bg-soft font-medium" : "text-muted hover:text-fg"
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <ThemeButton />
            <button
              type="button"
              onClick={() => setShowAdmin(true)}
              className={`rounded-lg px-2 py-1.5 text-sm hover:text-fg ${
                props.admin ? "font-medium" : "text-muted"
              }`}
            >
              Admin
            </button>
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
