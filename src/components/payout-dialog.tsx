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
  const { admin, openAdmin, discordGroupId } = useApp();
  const [sendDiscord, setSendDiscord] = useState(false);
  const [receipt, setReceipt] = useState<{
    path: string;
    delivery: string[];
  }>();
  const canSend =
    admin && !game && !!discordGroupId && details.groupId === discordGroupId;
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function save(event: FormEvent) {
    event.preventDefault();
    if (pending || receipt) return;
    setError("");
    startTransition(async () => {
      const { title, groupId, day, links } = details;
      const result = await saveGame({
        id: game?.id,
        sendDiscord: canSend && sendDiscord,
        title,
        groupId,
        day,
        links,
        rows,
      });
      if (result.error !== undefined) return setError(result.error);
      const path = `/groups/${groupId}/games?game=${result.id}`;
      if (result.delivery)
        return setReceipt({ path, delivery: result.delivery });
      onSaved();
      navigate(path);
    });
  }

  if (receipt) {
    const finish = () => {
      onSaved();
      navigate(receipt.path);
    };
    return (
      <Dialog title="Game saved" onClose={finish} size="sm:max-w-md">
        <h3 className="font-medium">Discord messages</h3>
        <ul className="my-3 space-y-1 text-sm">
          {receipt.delivery.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="mb-4 text-sm text-muted">
          Check any unconfirmed messages directly. Saving again would duplicate
          the game.
        </p>
        <button type="button" className="btn btn-primary" onClick={finish}>
          View game
        </button>
      </Dialog>
    );
  }

  return (
    <Dialog
      title="Payouts"
      action={<ShareButton title={details.title} players={players} />}
      onClose={() => {
        if (!pending) onClose();
      }}
    >
      <Settlement players={players} />
      <form onSubmit={save} className="mt-6 border-t border-line pt-5">
        {admin && !game && (
          <fieldset disabled={pending} className="mb-4">
            <DetailsFields
              value={details}
              onChange={(next) => {
                if (next.groupId !== details.groupId) setSendDiscord(false);
                onDetails(next);
              }}
            />
            {canSend && (
              <label className="mt-4 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={sendDiscord}
                  onChange={(event) => setSendDiscord(event.target.checked)}
                />
                DM linked winners their payouts on Discord
              </label>
            )}
          </fieldset>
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
