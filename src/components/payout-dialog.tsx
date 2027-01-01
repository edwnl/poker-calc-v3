"use client";

import { type FormEvent, useState, useTransition } from "react";
import { type GameInput, saveGame } from "@/app/actions";
import { navigate } from "@/lib/navigation";
import type { Game, Player } from "@/lib/poker";
import { useApp } from "./app";
import { Dialog } from "./dialog";
import { Settlement } from "./settlement";
import { ShareButton } from "./share-button";

/** Shows anyone the payouts. Saving them takes the admin password. */
export function PayoutDialog({
  game,
  players,
  rows,
  onClose,
  onSaved,
}: {
  game?: Game;
  players: Player[];
  rows: GameInput["rows"];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { admin, groups, group, today } = useApp();
  const [saving, setSaving] = useState(admin);
  const [title, setTitle] = useState(game?.title ?? today);
  const [groupId, setGroupId] = useState(
    game?.groupId ?? group?.id ?? groups[0]?.id ?? "",
  );
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function save(event: FormEvent) {
    event.preventDefault();
    setError("");
    startTransition(async () => {
      const result = await saveGame({
        id: game?.id,
        groupId,
        title,
        password,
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
      action={<ShareButton title={title} players={players} />}
      onClose={onClose}
    >
      <Settlement players={players} />
      <div className="mt-6 border-t border-line pt-5">
        {saving ? (
          <form onSubmit={save} className="flex flex-col gap-2 sm:flex-row">
            <input
              aria-label="Title"
              placeholder="Title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={100}
              required
              className="field"
            />
            {!game && (
              <select
                aria-label="Group"
                value={groupId}
                onChange={(event) => setGroupId(event.target.value)}
                className="field"
              >
                {groups.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            )}
            {!admin && (
              <input
                type="password"
                aria-label="Admin password"
                placeholder="Admin password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                className="field"
              />
            )}
            <button
              type="submit"
              disabled={pending}
              className="btn btn-primary shrink-0"
            >
              {pending ? "Saving" : "Save game"}
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setSaving(true)}
            className="btn w-full sm:w-auto"
          >
            Save game
          </button>
        )}
        {error && (
          <p role="alert" className="mt-3 text-sm">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
