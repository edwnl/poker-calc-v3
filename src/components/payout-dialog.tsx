"use client";

import { type FormEvent, useState, useTransition } from "react";
import { type GameDetails, type GameInput, saveGame } from "@/app/actions";
import { navigate } from "@/lib/navigation";
import type { Game, Player } from "@/lib/poker";
import { useApp } from "./app";
import { DetailsFields } from "./details-fields";
import { Dialog } from "./dialog";
import { Settlement } from "./settlement";
import { ShareButton } from "./share-button";

/** Shows anyone the payouts. Only admins can save them. */
export function PayoutDialog({
  game,
  players,
  rows,
  details,
  onDetails,
  onClose,
  onSaved,
}: {
  game?: Game;
  players: Player[];
  rows: GameInput["rows"];
  details: GameDetails;
  onDetails: (details: GameDetails) => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { admin, openAdmin } = useApp();
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function save(event: FormEvent) {
    event.preventDefault();
    setError("");
    startTransition(async () => {
      const { title, groupId, day, time, playedAt, links } = details;
      const result = await saveGame({
        id: game?.id,
        title,
        groupId,
        day,
        time,
        playedAt,
        links,
        rows,
      });
      if (result.error !== undefined) return setError(result.error);
      onSaved();
      navigate(`/groups/${groupId}/games?game=${result.id}`);
    });
  }

  return (
    <Dialog
      title="Payouts"
      action={<ShareButton title={details.title} players={players} />}
      onClose={onClose}
    >
      <Settlement players={players} />
      <form onSubmit={save} className="mt-6 border-t border-line pt-5">
        {admin && !game && (
          <div className="mb-4">
            <DetailsFields value={details} onChange={onDetails} />
          </div>
        )}
        <div className="flex items-center justify-end gap-3 text-sm">
          {!admin && (
            <p className="text-muted">
              Only admins can save games.{" "}
              <button
                type="button"
                onClick={openAdmin}
                className="font-medium text-fg underline underline-offset-2"
              >
                Sign in
              </button>
            </p>
          )}
          {error && (
            <p role="alert" className="text-loss">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={!admin || pending}
            className="btn btn-primary"
          >
            {pending ? "Saving" : game ? "Save changes" : "Save game"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
