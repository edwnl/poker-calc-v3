"use client";

import { ArrowUpRight } from "lucide-react";
import { type ReactNode, useEffect, useState, useTransition } from "react";
import { archiveGame, getVersions, restoreVersion } from "@/app/actions";
import { closePopup, navigate, openPopup } from "@/lib/navigation";
import { type Game, mergePlayers } from "@/lib/poker";
import { useApp } from "./app";
import { Dialog } from "./dialog";
import { useGamePayments } from "./game-payments";
import { Settlement } from "./settlement";
import { ShareButton } from "./share-button";

export function GameDialog({ game }: { game: Game }) {
  const { admin, archive, groups } = useApp();
  const players = mergePlayers(game.players);
  const group = groups.find((g) => g.id === game.groupId);
  const archived = archive.some((g) => g.id === game.id);
  const payments = useGamePayments(admin && !archived ? game.id : undefined);

  return (
    <Dialog
      title={game.title}
      subtitle={`#${game.number} · ${group?.name} · ${game.date}${archived ? " · Archived" : ""}`}
      action={
        <div
          className={`flex items-center gap-2 ${payments.button ? "max-sm:order-last max-sm:w-full" : ""}`}
        >
          {payments.button}
          <ShareButton
            title={`#${game.number} ${game.title}`}
            players={players}
            link={!archived}
          />
        </div>
      }
      onClose={closePopup}
    >
      <Settlement
        progress={payments.progress}
        payout={payments.payout}
        players={players}
        onPlayer={archived ? undefined : (name) => openPopup("player", name)}
      />
      {game.links.map((link) => (
        <a
          key={link}
          href={link}
          target="_blank"
          rel="noreferrer"
          className="mt-6 mr-4 inline-flex items-center gap-1 text-sm underline underline-offset-2"
        >
          View on PokerNow
          <ArrowUpRight size={14} />
        </a>
      ))}
      {admin && <AdminTools game={game} archived={archived} />}
    </Dialog>
  );
}

function AdminTools({ game, archived }: { game: Game; archived: boolean }) {
  const [asked, setAsked] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [pending, startTransition] = useTransition();

  const button = (label: ReactNode, onClick: () => void, primary = false) => (
    <button
      type="button"
      disabled={pending}
      onClick={onClick}
      className={`btn ${primary ? "btn-primary" : ""}`}
    >
      {label}
    </button>
  );
  const setArchived = (value: boolean) =>
    startTransition(async () => {
      await archiveGame(game.id, value);
      closePopup();
    });

  return (
    <div className="mt-6 border-t border-line pt-5">
      <div className="flex flex-wrap justify-end gap-2">
        {asked ? (
          <>
            {button("Cancel", () => setAsked(false))}
            {button("Move to archive", () => setArchived(true), true)}
          </>
        ) : (
          <>
            {button(showHistory ? "Hide history" : "History", () =>
              setShowHistory(!showHistory),
            )}
            {archived ? (
              button("Restore game", () => setArchived(false), true)
            ) : (
              <>
                {button("Edit", () =>
                  navigate(
                    `/groups/${game.groupId}/calculator?edit=${game.id}`,
                  ),
                )}
                {button("Delete", () => setAsked(true))}
              </>
            )}
          </>
        )}
      </div>
      {showHistory && <History game={game} />}
    </div>
  );
}

/** Every version of the game, newest first. */
function History({ game }: { game: Game }) {
  const [versions, setVersions] =
    useState<Awaited<ReturnType<typeof getVersions>>>();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    getVersions(game.id).then(setVersions);
  }, [game.id]);

  function restore(index: number) {
    startTransition(async () => {
      await restoreVersion(game.id, index);
      setVersions(await getVersions(game.id));
    });
  }

  if (!versions) return null;
  return (
    <ol className="mt-4 animate-fade text-sm">
      {versions.map((version) => (
        <li
          key={version.index}
          className="flex items-start justify-between gap-4 border-t border-line py-3"
        >
          <div className="min-w-0">
            <p>
              <span className="font-medium">{version.note}</span>
              <span className="text-muted">
                {version.time && ` · ${version.time}`}
              </span>
            </p>
            {version.changes.map((change) => (
              <p key={change} className="text-xs break-words text-muted">
                {change}
              </p>
            ))}
          </div>
          {version.current ? (
            <span className="text-xs text-muted">Current</span>
          ) : (
            <button
              type="button"
              disabled={pending}
              onClick={() => restore(version.index)}
              className="shrink-0 text-xs font-medium underline underline-offset-2"
            >
              Restore
            </button>
          )}
        </li>
      ))}
    </ol>
  );
}
