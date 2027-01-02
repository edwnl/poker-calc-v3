"use client";

import { ArrowUpRight } from "lucide-react";
import { type ReactNode, useEffect, useState, useTransition } from "react";
import { archiveGame, getVersions, restoreVersion } from "@/app/actions";
import type { PaymentEvent } from "@/lib/beem";
import { closePopup, navigate, openPopup } from "@/lib/navigation";
import { type Game, mergePlayers, money } from "@/lib/poker";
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
        <ShareButton
          title={`#${game.number} ${game.title}`}
          players={players}
          link={!archived}
        />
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
      {admin && (
        <AdminTools game={game} archived={archived} payments={payments} />
      )}
    </Dialog>
  );
}

function AdminTools({
  game,
  archived,
  payments,
}: {
  game: Game;
  archived: boolean;
  payments: ReturnType<typeof useGamePayments>;
}) {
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
            {payments.button}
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
      {showHistory && <History game={game} payments={payments.history} />}
    </div>
  );
}

/** Every version of the game, newest first. */
function History({
  game,
  payments,
}: {
  game: Game;
  payments?: PaymentEvent[];
}) {
  const [data, setVersions] =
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

  if (!data) return null;
  const events = payments ?? data.payments;
  return (
    <>
      {events.length > 0 && (
        <section className="mt-5 text-sm">
          <h3 className="mb-2 font-medium">Beem history</h3>
          <ol>
            {events.toReversed().map((event, i) => (
              <li
                key={`${event.to}-${event.at ?? i}-${event.action}`}
                className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2"
              >
                <span>
                  {event.to} · {money(event.amount)} ·{" "}
                  {event.action === "sent"
                    ? "Split sent"
                    : event.action === "reopened"
                      ? "Marked unresolved"
                      : "Marked resolved"}
                </span>
                {event.at && (
                  <time
                    className="text-xs text-muted"
                    dateTime={new Date(event.at).toISOString()}
                  >
                    {new Date(event.at).toLocaleString("en-AU", {
                      dateStyle: "medium",
                      timeStyle: "medium",
                      timeZone: "Australia/Sydney",
                    })}
                  </time>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
      <ol className="mt-4 animate-fade text-sm">
        {data.versions.map((version) => (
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
    </>
  );
}
