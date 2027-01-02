"use client";
import { useCallback, useEffect, useState } from "react";
import type { Directory } from "@/lib/beem";

import { Dialog } from "./dialog";

type List = Directory & { names: string[] };

export async function post<T>(
  path: "lookup" | "split",
  body: unknown,
): Promise<T> {
  const response = await fetch(`/api/beem/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      [result.errors.join(" "), result.traceId && `Trace ID ${result.traceId}`]
        .filter(Boolean)
        .join(" "),
    );
  return result;
}

export function BeemDialog({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<List>();
  const [draft, setDraft] = useState(new Map<string, string>());
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(async (action: string, params = {}) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await post<List>("lookup", { action, ...params });
      setList(data);
      setDraft(new Map());
      if (action === "refresh") setNotice(`${data.rows.length} members in GG`);
      if (action === "map") setNotice("All changes saved");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load GG.");
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void load("saved");
  }, [load]);
  const changes = list?.rows
    .filter((row) => draft.has(row.user_id))
    .map(({ handle, user_id }) => ({
      handle,
      user_id,
      name: draft.get(user_id),
    }));
  const canDiscard = () =>
    !draft.size || window.confirm("Discard unsaved GG mappings?");
  const filter = search.trim().replace(/^@/, "").toLowerCase();
  const matches = list?.rows.filter((m) =>
    m.handle.toLowerCase().includes(filter),
  );
  return (
    <Dialog
      title="GG members"
      subtitle="Beem identities are read-only. Choose a website player to link each account."
      onClose={() => {
        if (canDiscard()) onClose();
      }}
      action={
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !draft.size}
          onClick={() => load("map", { revision: list?.revision, changes })}
        >
          {busy && draft.size ? "Saving..." : "Save all"}
        </button>
      }
    >
      <fieldset disabled={busy} className="space-y-4 text-sm">
        <div className="flex gap-2">
          <input
            type="search"
            aria-label="Find by handle"
            className="field"
            placeholder="Find @handle"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button
            type="button"
            className="btn"
            onClick={() => {
              if (canDiscard()) void load("refresh");
            }}
          >
            Refresh GG
          </button>
        </div>
        <div
          role="status"
          className={`sticky top-0 z-10 bg-bg py-2 ${error ? "text-loss" : "text-muted"}`}
        >
          {busy
            ? "Loading..."
            : error ||
              notice ||
              (draft.size
                ? `${draft.size} unsaved ${draft.size === 1 ? "change" : "changes"}`
                : "Type or select a website player. Clear a name to unlink it.")}
        </div>
        {matches?.length === 0 && (
          <p>No matching members. Refresh GG to check for new handles.</p>
        )}
        <datalist id="gg-players">
          {list?.names.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <div className="divide-y divide-line">
          {matches?.map((row) => (
            <div
              className="flex flex-wrap items-center gap-3 py-3"
              key={row.user_id}
            >
              <div className="min-w-0 flex-auto">
                <p className="font-medium">@{row.handle}</p>
                <p className="break-all text-xs text-muted">
                  Member ID {row.member_id}
                </p>
                <p className="break-all text-xs text-muted">
                  User ID {row.user_id}
                </p>
              </div>
              <div className="w-full sm:w-72">
                <input
                  className="field"
                  aria-label={`Website player for @${row.handle}`}
                  list="gg-players"
                  autoComplete="off"
                  placeholder="Unmapped"
                  value={draft.get(row.user_id) ?? row.name}
                  onChange={(e) => {
                    const next = new Map(draft);
                    if (e.target.value === row.name) next.delete(row.user_id);
                    else next.set(row.user_id, e.target.value);
                    setDraft(next);
                    setNotice("");
                    setError("");
                  }}
                />
                {row.name &&
                  !draft.has(row.user_id) &&
                  !list?.names.includes(row.name) && (
                    <p className="text-xs text-warn">Player missing</p>
                  )}
              </div>
            </div>
          ))}
        </div>
      </fieldset>
    </Dialog>
  );
}
