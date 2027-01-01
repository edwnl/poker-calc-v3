"use client";

import { Check, Share } from "lucide-react";
import { useState } from "react";
import { money, type Player, requests } from "@/lib/poker";

/** Opens the phone's share sheet, or copies where there isn't one. */
export function ShareButton({
  title,
  players,
  link = false,
}: {
  title: string;
  players: Player[];
  link?: boolean; // only saved games have an address worth sharing
}) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const text = [
      title,
      ...requests(players).map(({ to, total, transfers }) =>
        [
          `${to} requests ${money(total)}`,
          ...transfers.map((t) => `• ${t.from} ${money(t.amount)}`),
        ].join("\n"),
      ),
    ].join("\n\n");
    const url = link ? window.location.href : undefined;
    try {
      if (navigator.share) {
        await navigator.share({ title, text, url });
      } else {
        await navigator.clipboard.writeText(url ? `${text}\n\n${url}` : text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2_000);
      }
    } catch {
      // Closing the share sheet lands here too.
    }
  }

  return (
    <button type="button" onClick={share} className="btn h-9">
      {copied ? <Check size={16} /> : <Share size={16} />}
      {copied ? "Copied" : "Share"}
    </button>
  );
}
