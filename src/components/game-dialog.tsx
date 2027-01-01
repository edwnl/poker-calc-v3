"use client";

import { useState, useTransition } from "react";
import { deleteGame } from "@/app/actions";
import { closePopup, navigate, openPopup } from "@/lib/navigation";
import { type Game, mergePlayers } from "@/lib/poker";
import { useApp } from "./app";
import { Dialog } from "./dialog";
import { Settlement } from "./settlement";
import { ShareButton } from "./share-button";

export function GameDialog({ game }: { game: Game }) {
  const { admin, groups } = useApp();
  const [asked, setAsked] = useState(false);
  const [pending, startTransition] = useTransition();
  const players = mergePlayers(game.players);
  const group = groups.find((g) => g.id === game.groupId);

  function remove() {
    startTransition(async () => {
      await deleteGame(game.id);
      closePopup();
    });
  }

  return (
    <Dialog
      title={game.title}
      subtitle={`#${game.number} · ${group?.name} · ${game.date}`}
      action={
        <ShareButton
          title={`#${game.number} ${game.title}`}
          players={players}
          link
        />
      }
      onClose={closePopup}
    >
      <Settlement
        players={players}
        onPlayer={(name) => openPopup("player", name)}
      />
      {admin && (
        <div className="mt-6 flex justify-end gap-2">
          {asked ? (
            <>
              <button
                type="button"
                onClick={() => setAsked(false)}
                className="btn"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={remove}
                className="btn btn-primary"
              >
                Delete game
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() =>
                  navigate(`/groups/${game.groupId}/calculator?edit=${game.id}`)
                }
                className="btn"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => setAsked(true)}
                className="btn"
              >
                Delete
              </button>
            </>
          )}
        </div>
      )}
    </Dialog>
  );
}
