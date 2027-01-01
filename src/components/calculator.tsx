"use client";

import { Plus, X } from "lucide-react";
import { type FormEvent, useState, useTransition } from "react";
import { importLedger } from "@/app/actions";
import {
  type Game,
  matchPlayer,
  mergePlayers,
  money,
  nameKey,
  parseMoney,
  sum,
} from "@/lib/poker";
import { Amount } from "./amount";
import { useApp } from "./app";
import { PayoutDialog } from "./payout-dialog";

type Row = {
  id: number;
  name: string;
  buyIn: string;
  cashOut: string;
  nicknames: string[]; // from PokerNow
};

const BLANK = { name: "", buyIn: "", cashOut: "", nicknames: [] };
const EMPTY: Row[] = [1, 2, 3, 4].map((id) => ({ ...BLANK, id }));
const COLUMNS =
  "grid grid-cols-[1fr_5rem_5rem_1.5rem] gap-1.5 sm:grid-cols-[1fr_8rem_8rem_2rem] sm:gap-2";

let lastId = EMPTY.length;
const newId = () => ++lastId;

const dollars = (cents: number) =>
  (cents / 100).toFixed(Number.isInteger(cents) ? 2 : 3);

const isBlank = (row: Row) => !row.name && !row.buyIn && !row.cashOut;

/** Works out a game's payouts. Editing starts from a saved game. */
export function Calculator({ game }: { game?: Game }) {
  const { groups, group, players: stats } = useApp();
  const aliases = group
    ? group.aliases
    : groups.flatMap((other) => other.aliases);
  const knownNames = stats.map((player) => player.name);

  const [rows, setRows] = useState<Row[]>(
    () =>
      game?.players.map((player, i) => ({
        id: i,
        name: player.name,
        buyIn: dollars(player.buyIn),
        cashOut: dollars(player.cashOut),
        nicknames: [],
      })) ?? EMPTY,
  );
  const [link, setLink] = useState("");
  const [imported, setImported] = useState<string[]>([]);
  const [chipsAreCents, setChipsAreCents] = useState(true);
  const [error, setError] = useState("");
  const [importing, startImport] = useTransition();
  const [showPayouts, setShowPayouts] = useState(false);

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
  const players = mergePlayers(
    valid.map(({ name, buyIn, cashOut }) => ({ name, buyIn, cashOut })),
    knownNames,
  );
  const totalIn = sum(parsed.map((row) => row.buyIn ?? 0));
  const totalOut = sum(parsed.map((row) => row.cashOut ?? 0));
  const ready =
    valid.length === filled.length &&
    players.length > 1 &&
    totalIn > 0 &&
    totalIn === totalOut;

  const update = (id: number, changes: Partial<Row>) =>
    setRows(rows.map((row) => (row.id === id ? { ...row, ...changes } : row)));

  function clear() {
    setRows(EMPTY);
    setImported([]);
    setError("");
    setShowPayouts(false);
  }

  function runImport(event: FormEvent) {
    event.preventDefault();
    setError("");
    startImport(async () => {
      const ledger = await importLedger(link);
      if (ledger.error !== undefined) return setError(ledger.error);
      if (imported.includes(ledger.id)) return setError("Already imported.");
      const scale = ledger.inCents ? 1 : 100;
      const added = ledger.accounts.map((account) => ({
        id: newId(),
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

  return (
    <div className="grid animate-fade items-start gap-x-12 pt-1 lg:grid-cols-[1fr_18rem]">
      <div>
        {!game && (
          <form onSubmit={runImport} className="mb-4">
            <div className="flex gap-2">
              <input
                aria-label="PokerNow link"
                placeholder="PokerNow link"
                inputMode="url"
                value={link}
                onChange={(event) => setLink(event.target.value)}
                className="field"
              />
              <button
                type="submit"
                disabled={!link.trim() || importing}
                className="btn"
              >
                {importing ? "Importing" : "Import"}
              </button>
            </div>
            {error && (
              <p role="alert" className="mt-2 text-sm">
                {error}
              </p>
            )}
            {imported.length > 0 && (
              <label className="mt-3 flex animate-fade items-center justify-between text-sm text-muted">
                100 chips are worth
                <select
                  value={chipsAreCents ? "cents" : "dollars"}
                  onChange={(event) =>
                    changeUnit(event.target.value === "cents")
                  }
                  className="rounded-lg bg-soft px-2 py-1.5 text-fg"
                >
                  <option value="cents">$1</option>
                  <option value="dollars">$100</option>
                </select>
              </label>
            )}
          </form>
        )}

        <datalist id="players">
          {knownNames.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <div className={`${COLUMNS} pb-1.5 text-xs text-muted`}>
          <span>
            {game ? `Editing #${game.number} ${game.title}` : "Player"}
          </span>
          <span className="pr-3 text-right">Buy-in</span>
          <span className="pr-3 text-right">Cash-out</span>
        </div>
        <ul className="space-y-1.5">
          {rows.map((row) => (
            <RowFields
              key={row.id}
              row={row}
              knownNames={knownNames}
              merged={
                nameKey(row.name) !== "" &&
                rows.filter((r) => nameKey(r.name) === nameKey(row.name))
                  .length > 1
              }
              onChange={(changes) => update(row.id, changes)}
              onRemove={() => setRows(rows.filter((r) => r.id !== row.id))}
            />
          ))}
        </ul>
        <div className="mt-2 flex justify-between text-sm">
          <button
            type="button"
            onClick={() => setRows([...rows, { ...BLANK, id: newId() }])}
            className="flex items-center gap-1.5 py-2 font-medium"
          >
            <Plus size={16} />
            Add player
          </button>
          {!game && filled.length > 0 && (
            <button
              type="button"
              onClick={clear}
              className="py-2 text-muted hover:text-fg"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Follows along at the bottom on phones and beside the rows on desktop. */}
      <div className="sticky bottom-0 -mx-4 mt-2 flex items-center gap-4 border-t border-line bg-bg px-4 py-3 sm:mx-0 sm:px-0 lg:top-20 lg:bottom-auto lg:mt-0 lg:flex-col lg:items-stretch lg:rounded-2xl lg:border lg:p-5">
        <dl className="grid flex-1 grid-cols-[auto_1fr] gap-x-3 text-xs tabular-nums lg:gap-y-2 lg:text-sm">
          <dt className="text-muted">In</dt>
          <dd className="lg:text-right">{money(totalIn)}</dd>
          <dt className="text-muted">Out</dt>
          <dd className="lg:text-right">{money(totalOut)}</dd>
          <dt className="text-muted">Difference</dt>
          <dd className="font-medium lg:text-right">
            <Amount cents={totalOut - totalIn} />
          </dd>
        </dl>
        <button
          type="button"
          disabled={!ready}
          onClick={() => setShowPayouts(true)}
          className="btn btn-primary h-11"
        >
          {totalIn !== totalOut ? "Not balanced" : "See payouts"}
        </button>
      </div>

      {showPayouts && (
        <PayoutDialog
          game={game}
          players={players}
          rows={valid}
          onClose={() => setShowPayouts(false)}
          onSaved={clear}
        />
      )}
    </div>
  );
}

function RowFields({
  row,
  knownNames,
  merged,
  onChange,
  onRemove,
}: {
  row: Row;
  knownNames: string[];
  merged: boolean;
  onChange: (changes: Partial<Row>) => void;
  onRemove: () => void;
}) {
  const key = nameKey(row.name);
  const isNew = key && !knownNames.some((name) => nameKey(name) === key);
  const nicknames = row.nicknames.filter((name) => nameKey(name) !== key);
  const status = merged
    ? "Merged"
    : isNew && knownNames.length > 0 && "New player";
  const amount = (label: string, field: "buyIn" | "cashOut") => (
    <input
      aria-label={label}
      placeholder="0.00"
      inputMode="decimal"
      autoComplete="off"
      value={row[field]}
      aria-invalid={parseMoney(row[field]) === null}
      onChange={(event) => onChange({ [field]: event.target.value })}
      className="field px-2 text-right tabular-nums aria-invalid:border-loss sm:px-3"
    />
  );
  return (
    <li>
      <div className={COLUMNS}>
        <input
          aria-label="Player"
          placeholder="Name"
          list="players"
          autoComplete="off"
          value={row.name}
          onChange={(event) => onChange({ name: event.target.value })}
          className="field"
        />
        {amount("Buy-in", "buyIn")}
        {amount("Cash-out", "cashOut")}
        <button
          type="button"
          aria-label={`Remove ${row.name || "player"}`}
          onClick={onRemove}
          className="flex items-center justify-center text-muted hover:text-fg"
        >
          <X size={16} />
        </button>
      </div>
      {(status || nicknames.length > 0) && (
        <p className="flex gap-2 px-3 pt-1 pb-0.5 text-xs text-muted">
          {status && (
            <span className="shrink-0 font-medium text-fg">{status}</span>
          )}
          <span className="truncate">{nicknames.join(", ")}</span>
        </p>
      )}
    </li>
  );
}
