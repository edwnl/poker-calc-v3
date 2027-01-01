"use client";

import { Plus, X } from "lucide-react";
import { type FormEvent, useState, useTransition } from "react";
import { importLedger, saveGame } from "@/app/actions";
import {
  type Alias,
  matchPlayer,
  mergePlayers,
  money,
  nameKey,
  net,
  type Player,
  parseMoney,
  settle,
  signedMoney,
  sum,
} from "@/lib/poker";
import { Transfers } from "./transfers";

type Row = {
  id: string;
  name: string;
  buyIn: string;
  cashOut: string;
  nicknames: string[]; // from PokerNow
};

const emptyRow = (): Row => ({
  id: crypto.randomUUID(),
  name: "",
  buyIn: "",
  cashOut: "",
  nicknames: [],
});

const dollars = (cents: number) =>
  (cents / 100).toFixed(Number.isInteger(cents) ? 2 : 3);

const isBlank = (row: Row) => !row.name && !row.buyIn && !row.cashOut;

function AmountField(props: {
  label: string;
  short: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative">
      <input
        aria-label={props.label}
        placeholder="0.00"
        inputMode="decimal"
        autoComplete="off"
        value={props.value}
        aria-invalid={parseMoney(props.value) === null}
        onChange={(event) => props.onChange(event.target.value)}
        className="field pl-11 text-right tabular-nums aria-invalid:border-fg"
      />
      <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-xs text-muted">
        {props.short}
      </span>
    </div>
  );
}

export function GameForm({
  groupId,
  aliases = [],
  knownNames,
  game,
  defaultTitle = "",
}: {
  groupId: string;
  aliases?: Alias[];
  knownNames: string[];
  game?: { number: number; title: string; players: Player[] };
  defaultTitle?: string;
}) {
  const [title, setTitle] = useState(game?.title ?? defaultTitle);
  const [rows, setRows] = useState<Row[]>(
    () =>
      game?.players.map((player, i) => ({
        id: String(i),
        name: player.name,
        buyIn: dollars(player.buyIn),
        cashOut: dollars(player.cashOut),
        nicknames: [],
      })) ?? ["a", "b"].map((id) => ({ ...emptyRow(), id })),
  );
  const [link, setLink] = useState("");
  const [imported, setImported] = useState<string[]>([]);
  const [chipsAreCents, setChipsAreCents] = useState(true);
  const [error, setError] = useState("");
  const [importing, startImport] = useTransition();
  const [saving, startSave] = useTransition();

  const filled = rows.filter((row) => !isBlank(row));
  const parsed = filled.map((row) => ({
    name: row.name.trim(),
    buyIn: parseMoney(row.buyIn),
    cashOut: parseMoney(row.cashOut),
    nicknames: row.nicknames,
  }));
  const valid = parsed.flatMap(({ buyIn, cashOut, ...row }) =>
    row.name && buyIn !== null && cashOut !== null
      ? [{ ...row, buyIn, cashOut }]
      : [],
  );
  const players = mergePlayers(valid, knownNames);
  const totalIn = sum(parsed.map((row) => row.buyIn ?? 0));
  const totalOut = sum(parsed.map((row) => row.cashOut ?? 0));
  const complete = valid.length === filled.length;
  const balanced = totalIn > 0 && totalIn === totalOut;
  const ready = complete && balanced && players.length > 1;

  const update = (id: string, changes: Partial<Row>) =>
    setRows(rows.map((row) => (row.id === id ? { ...row, ...changes } : row)));

  function runImport() {
    setError("");
    startImport(async () => {
      const ledger = await importLedger(link);
      if (ledger.error !== undefined) return setError(ledger.error);
      if (imported.includes(ledger.id)) return setError("Already imported.");
      const scale = ledger.inCents ? 1 : 100;
      const added = ledger.accounts.map((account) => ({
        ...emptyRow(),
        name: matchPlayer(account.nicknames, aliases, knownNames),
        buyIn: dollars(account.buyIn * scale),
        cashOut: dollars(account.cashOut * scale),
        nicknames: account.nicknames,
      }));
      // Keep accounts of the same player next to each other.
      added.sort((a, b) => a.name.localeCompare(b.name));
      setRows([...filled, ...added]);
      setImported([...imported, ledger.id]);
      setChipsAreCents(ledger.inCents);
      setLink("");
    });
  }

  /** Corrects the guess about what a chip is worth. */
  function changeUnit(cents: boolean) {
    setChipsAreCents(cents);
    const rescale = (text: string) => {
      const value = parseMoney(text);
      return value === null ? text : dollars(cents ? value / 100 : value * 100);
    };
    setRows(
      rows.map((row) =>
        row.nicknames.length
          ? {
              ...row,
              buyIn: rescale(row.buyIn),
              cashOut: rescale(row.cashOut),
            }
          : row,
      ),
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    startSave(async () => {
      const result = await saveGame({
        groupId,
        number: game?.number,
        title,
        rows: valid,
      });
      if (result) setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-8">
      <input
        aria-label="Title"
        placeholder="Title"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={100}
        required
        className="w-full bg-transparent text-xl font-semibold outline-none placeholder:text-muted"
      />

      {!game && (
        <div>
          <div className="flex gap-2">
            <input
              aria-label="PokerNow link"
              placeholder="PokerNow link"
              inputMode="url"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (link.trim() && !importing) runImport();
              }}
              className="field"
            />
            <button
              type="button"
              disabled={!link.trim() || importing}
              onClick={runImport}
              className="btn"
            >
              {importing ? "Importing" : "Import"}
            </button>
          </div>
          {imported.length > 0 && (
            <label className="mt-3 flex items-center justify-between text-sm text-muted">
              100 chips are worth
              <select
                value={chipsAreCents ? "cents" : "dollars"}
                onChange={(event) => changeUnit(event.target.value === "cents")}
                className="rounded-lg bg-soft px-2 py-1.5 text-fg"
              >
                <option value="cents">$1</option>
                <option value="dollars">$100</option>
              </select>
            </label>
          )}
        </div>
      )}

      <div>
        <datalist id="players">
          {knownNames.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <ul className="divide-y divide-line border-y border-line">
          {rows.map((row) => {
            const key = nameKey(row.name);
            const isNew = key && !knownNames.some((n) => nameKey(n) === key);
            const merged =
              key && rows.filter((r) => nameKey(r.name) === key).length > 1;
            const nicknames = row.nicknames.filter((n) => nameKey(n) !== key);
            const status = merged
              ? "Merged"
              : isNew && knownNames.length > 0 && "New player";
            return (
              <li key={row.id} className="py-4">
                <div className="grid grid-cols-[1fr_1fr_2.75rem] gap-2 sm:grid-cols-[2fr_1fr_1fr_2.75rem]">
                  <input
                    aria-label="Player"
                    placeholder="Player"
                    list="players"
                    autoComplete="off"
                    value={row.name}
                    onChange={(event) =>
                      update(row.id, { name: event.target.value })
                    }
                    className="field col-span-2 sm:col-span-1"
                  />
                  <button
                    type="button"
                    aria-label={`Remove ${row.name || "player"}`}
                    onClick={() =>
                      setRows(rows.filter((other) => other.id !== row.id))
                    }
                    className="flex items-center justify-center text-muted hover:text-fg sm:order-last"
                  >
                    <X size={18} />
                  </button>
                  <AmountField
                    label="Buy-in"
                    short="In"
                    value={row.buyIn}
                    onChange={(buyIn) => update(row.id, { buyIn })}
                  />
                  <AmountField
                    label="Cash-out"
                    short="Out"
                    value={row.cashOut}
                    onChange={(cashOut) => update(row.id, { cashOut })}
                  />
                </div>
                {(status || nicknames.length > 0) && (
                  <p className="mt-2 flex gap-2 text-xs text-muted">
                    {status && (
                      <span className="shrink-0 font-medium text-fg">
                        {status}
                      </span>
                    )}
                    <span className="truncate">{nicknames.join(", ")}</span>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          onClick={() => setRows([...rows, emptyRow()])}
          className="mt-3 flex items-center gap-2 py-2 text-sm font-medium"
        >
          <Plus size={16} />
          Add player
        </button>
      </div>

      <dl className="flex justify-between text-sm tabular-nums">
        {[
          ["In", money(totalIn)],
          ["Out", money(totalOut)],
          ["Difference", signedMoney(totalOut - totalIn)],
        ].map(([label, value]) => (
          <div key={label} className="last:text-right">
            <dt className="text-muted">{label}</dt>
            <dd className="mt-1 text-base font-medium">{value}</dd>
          </div>
        ))}
      </dl>

      {ready && (
        <div>
          <h2 className="mb-1 text-sm text-muted">Results</h2>
          <ul className="mb-6 divide-y divide-line text-sm">
            {players.map((player) => (
              <li key={player.name} className="flex justify-between gap-4 py-2">
                <span className="truncate">{player.name}</span>
                <span className="tabular-nums">{signedMoney(net(player))}</span>
              </li>
            ))}
          </ul>
          <h2 className="mb-3 text-sm text-muted">Payouts</h2>
          <Transfers transfers={settle(players)} />
        </div>
      )}

      <div className="space-y-3">
        {error && (
          <p role="alert" className="text-center text-sm">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={!ready || saving}
          className="btn btn-primary h-12 w-full"
        >
          {saving ? "Saving" : ready || !totalIn ? "Save game" : "Not balanced"}
        </button>
      </div>
    </form>
  );
}
