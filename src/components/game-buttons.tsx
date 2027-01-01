"use client";

import { Check, Share } from "lucide-react";
import { useState, useTransition } from "react";
import { deleteGame } from "@/app/actions";

/** Opens the phone's share sheet, or copies where there isn't one. */
export function ShareButton({ title, text }: { title: string; text: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title, text, url });
      } else {
        await navigator.clipboard.writeText(`${text}\n\n${url}`);
        setCopied(true);
        setTimeout(() => setCopied(false), 2_000);
      }
    } catch {
      // Closing the share sheet lands here too.
    }
  }

  return (
    <button type="button" onClick={share} className="btn">
      {copied ? <Check size={16} /> : <Share size={16} />}
      {copied ? "Copied" : "Share"}
    </button>
  );
}

export function DeleteButton(props: { groupId: string; number: number }) {
  const [asked, setAsked] = useState(false);
  const [pending, startTransition] = useTransition();
  if (!asked) {
    return (
      <button type="button" onClick={() => setAsked(true)} className="btn">
        Delete
      </button>
    );
  }
  return (
    <>
      <button type="button" onClick={() => setAsked(false)} className="btn">
        Cancel
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(() => deleteGame(props.groupId, props.number))
        }
        className="btn btn-primary"
      >
        Delete game
      </button>
    </>
  );
}
