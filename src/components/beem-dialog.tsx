"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { cents, type Member, randomShares, validExpense } from "@/lib/beem";
import { Dialog } from "./dialog";

type Person = Member & { share: string };
type Receipt = { id: string; amount: number };

async function post<T>(path: "lookup" | "split", body: unknown): Promise<T> {
  const response = await fetch(`/api/beem/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      result.errors
        .map((error: unknown) =>
          typeof error === "string" ? error : JSON.stringify(error),
        )
        .join(" · "),
    );
  return result;
}

export function BeemDialog({ onClose }: { onClose: () => void }) {
  const [people, setPeople] = useState<Person[]>([]);
  const [handle, setHandle] = useState("");
  const [total, setTotal] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState(false);
  const [receipt, setReceipt] = useState<Receipt>();
  const [front, ...others] = people;
  const amount = Number(total);
  const expense = {
    amount,
    message,
    payee_member_id: front?.member_id,
    payer_members: others.map((p) => ({
      payer_member_id: p.member_id,
      amount: Number(p.share),
    })),
  };
  const remainder =
    amount - others.reduce((sum, p) => sum + Number(p.share), 0);
  const valid = validExpense(expense);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(
        e instanceof Error &&
          !(e instanceof TypeError || e instanceof SyntaxError)
          ? e.message
          : review
            ? "Check GG in Beem before trying again."
            : "Lookup failed. Please retry.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    const member = await post<Member>("lookup", { handle });
    if (people.some((p) => p.member_id === member.member_id))
      throw new Error("Already included.");
    setPeople([...people, { ...member, share: "" }]);
    setHandle("");
  }

  return (
    <Dialog
      title="Beem · GG"
      subtitle={review ? "Review expense" : "Group expense in cents"}
      size="sm:max-w-md"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {receipt ? (
        <div className="space-y-3" role="status">
          <p className="font-semibold">Expense created · {receipt.amount}¢</p>
          <p className="break-all text-sm text-muted">
            Expense ID {receipt.id}
          </p>
          <button type="button" className="btn w-full" onClick={onClose}>
            Done
          </button>
        </div>
      ) : (
        <fieldset disabled={busy} className="min-w-0 space-y-4 text-sm">
          {review ? (
            <p className="break-words font-semibold">
              {message} · {amount}¢
            </p>
          ) : (
            <>
              <div className="flex gap-2">
                <label className="w-1/3">
                  Total (¢)
                  <input
                    className="field mt-1"
                    inputMode="numeric"
                    placeholder="100"
                    value={total}
                    onChange={(e) => {
                      if (/^\d*$/.test(e.target.value))
                        setTotal(e.target.value);
                    }}
                  />
                </label>
                <label className="min-w-0 flex-1">
                  Message
                  <input
                    className="field mt-1"
                    placeholder="Dinner"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                  />
                </label>
              </div>
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(add);
                }}
              >
                <input
                  className="field"
                  aria-label="Beem handle"
                  placeholder={
                    front ? "Payer handle" : "Who paid? Enter a handle"
                  }
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  required
                />
                <button className="btn" type="submit" disabled={!handle.trim()}>
                  {busy ? "Checking…" : "Look up & add"}
                </button>
              </form>
            </>
          )}
          {front && (
            <div className="divide-y divide-line border-y border-line">
              {people.map((p) => (
                <div key={p.member_id} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">@{p.handle}</p>
                    <p className="text-xs text-muted">
                      {p === front ? "Paid upfront" : "Owes"} · part of GG
                    </p>
                  </div>
                  {p === front ? (
                    <span className={remainder < 0 ? "text-loss" : ""}>
                      {total ? `${remainder}¢` : "—"} share
                    </span>
                  ) : review ? (
                    <span>{p.share}¢</span>
                  ) : (
                    <input
                      aria-label={`${p.handle} owes in cents`}
                      className="field max-w-24 text-right"
                      inputMode="numeric"
                      placeholder="Cents"
                      value={p.share}
                      onChange={(e) => {
                        const share = e.target.value;
                        if (/^\d*$/.test(share))
                          setPeople(
                            people.map((other) =>
                              other === p ? { ...p, share } : other,
                            ),
                          );
                      }}
                    />
                  )}
                  {!review && (
                    <button
                      type="button"
                      className="p-2 text-muted"
                      aria-label={`Remove ${p.handle}`}
                      onClick={() => {
                        setPeople(people.filter((other) => other !== p));
                        setError("");
                      }}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {error && (
            <p className="break-words text-loss" role="alert">
              {error}
            </p>
          )}
          {review ? (
            <div className="flex gap-2">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setReview(false);
                  setError("");
                }}
              >
                Edit
              </button>
              <button
                type="button"
                className="btn btn-primary flex-1"
                onClick={() =>
                  run(async () =>
                    setReceipt(await post<Receipt>("split", expense)),
                  )
                }
              >
                {busy ? "Sending…" : "Create GG expense"}
              </button>
            </div>
          ) : (
            <>
              <p className="text-xs text-muted">
                Add the person who paid first. Each payer owes at least 1¢. The
                remaining amount is the first person’s share.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn"
                  disabled={
                    !others.length || !cents(amount) || amount < others.length
                  }
                  onClick={() => {
                    const shares = randomShares(amount, others.length);
                    setPeople([
                      front,
                      ...others.map((p, i) => ({
                        ...p,
                        share: String(shares[i]),
                      })),
                    ]);
                  }}
                >
                  Random split
                </button>
                <button
                  type="button"
                  className="btn btn-primary flex-1"
                  disabled={!valid || !!handle.trim()}
                  onClick={() => {
                    setReview(true);
                    setError("");
                  }}
                >
                  Review split
                </button>
              </div>
            </>
          )}
        </fieldset>
      )}
    </Dialog>
  );
}
