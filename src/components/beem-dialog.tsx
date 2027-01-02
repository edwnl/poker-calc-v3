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
      if (action === "refresh") setNotice(`${data.rows.length} members in GG`);
      if (action === "map") setNotice("Mapping saved");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load GG.");
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void load("saved");
  }, [load]);
  const filter = search.trim().replace(/^@/, "").toLowerCase();
  const matches = list?.rows.filter((m) =>
    m.handle.toLowerCase().includes(filter),
  );
  return (
    <Dialog
      title="GG members"
      subtitle="Beem identities are read-only. Choose a website player to link each account."
      onClose={onClose}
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
            className="btn btn-primary"
            onClick={() => load("refresh")}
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
              "Saving verifies each handle against live GG membership."}
        </div>
        {matches?.length === 0 && (
          <p>No matching members. Refresh GG to check for new handles.</p>
        )}
        <div className="divide-y divide-line">
          {matches?.map((row) => (
            <form
              className="flex flex-wrap items-center gap-3 py-3"
              key={`${row.user_id}-${list?.revision}`}
              onSubmit={(e) => {
                e.preventDefault();
                void load("map", {
                  revision: list?.revision,
                  handle: row.handle,
                  user_id: row.user_id,
                  name: new FormData(e.currentTarget).get("player"),
                });
              }}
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
              <div className="flex w-full gap-2 sm:w-72">
                <select
                  className="field"
                  aria-label={`Website player for @${row.handle}`}
                  name="player"
                  key={row.name}
                  defaultValue={row.name}
                >
                  <option value="">Unmapped</option>
                  {row.name && !list?.names.includes(row.name) && (
                    <option disabled value={row.name}>
                      {row.name} (missing)
                    </option>
                  )}
                  {list?.names.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <button className="btn" type="submit">
                  Save
                </button>
              </div>
            </form>
          ))}
        </div>
      </fieldset>
    </Dialog>
  );
}
