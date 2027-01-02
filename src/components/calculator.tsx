"use client";

import { Plus, X } from "lucide-react";
import { type FormEvent, useState, useTransition } from "react";
import { type GameDetails, importLedger } from "@/app/actions";
import { formatDate } from "@/lib/game-time";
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
import { DetailsFields } from "./details-fields";
import { PageHeader } from "./page-header";
import { PayoutDialog } from "./payout-dialog";
import { PlayerPicker } from "./player-picker";

type Row = {
  id: number;
  name: string;
  /** Someone chose to add this name, so it needs no match. */
  isNew: boolean;
  buyIn: string;
  cashOut: string;
  nicknames: string[]; // from PokerNow
};

const BLANK = { name: "", isNew: false, buyIn: "", cashOut: "", nicknames: [] };
const EMPTY: Row[] = [1, 2, 3, 4].map((id) => ({ ...BLANK, id }));
const COLUMNS =
  "grid max-[440px]:grid-cols-[minmax(0,1fr)_4rem_4rem_1.75rem] grid-cols-[1fr_4.25rem_4.25rem_3.5rem_1.25rem] items-center gap-1 sm:grid-cols-[1fr_6rem_6rem_5.5rem_2rem] sm:gap-2";

let lastId = EMPTY.length;
const newId = () => ++lastId;

const dollars = (cents: number) =>
  (cents / 100).toFixed(Number.isInteger(cents) ? 2 : 3);

const isBlank = (row: Row) => !row.name && !row.buyIn && !row.cashOut;

/** Works out a game's payouts. Editing starts from a saved game. */
export function Calculator({ game }: { game?: Game }) {
  const { groups, group, games, players: stats, lifetime, today } = useApp();
  const players = stats.map((player) => player.name).sort();
  const others = lifetime
    .map((player) => player.name)
    .filter((name) => !players.some((p) => nameKey(p) === nameKey(name)))
    .sort();
  const everyone = [...players, ...others];
  const isKnown = (name: string) =>
    everyone.some((other) => nameKey(other) === nameKey(name));

  const blankDetails = (): GameDetails => ({
    title: today.date,
    groupId: group?.id ?? groups[0]?.id ?? "",
    day: today.day,
    time: "",
    links: "",
  });
  const [details, setDetails] = useState<GameDetails>(() =>
    game ? { ...game, links: game.links.join(" ") } : blankDetails(),
  );
  const [rows, setRows] = useState<Row[]>(
    () =>
      game?.players.map((player, i) => ({
        ...BLANK,
        id: i,
        name: player.name,
        buyIn: dollars(player.buyIn),
        cashOut: dollars(player.cashOut),
      })) ?? EMPTY,
  );
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [importing, startImport] = useTransition();
  const [showPayouts, setShowPayouts] = useState(false);

  // A new game goes to the open group, until someone picks another one.
  const [pickedGroup, setPickedGroup] = useState(Boolean(game));
  const currentDetails = pickedGroup
    ? details
    : { ...details, groupId: group?.id ?? groups[0]?.id ?? "" };

  const filled = rows.filter((row) => !isBlank(row));
  const isUnmatched = (row: Row) =>
    row.name !== "" && !row.isNew && !isKnown(row.name);
  const unmatched = filled.filter(isUnmatched);
  const parsed = filled.map((row) => ({
    name: row.name,
    buyIn: parseMoney(row.buyIn),
    cashOut: parseMoney(row.cashOut),
    nicknames: row.nicknames,
  }));
  const valid = parsed.flatMap(({ buyIn, cashOut, ...row }) =>
    row.name && buyIn !== null && cashOut !== null
      ? [{ ...row, buyIn, cashOut }]
      : [],
  );
  const merged = mergePlayers(
    valid.map(({ name, buyIn, cashOut }) => ({ name, buyIn, cashOut })),
    everyone,
  );
  const totalIn = sum(parsed.map((row) => row.buyIn ?? 0));
  const totalOut = sum(parsed.map((row) => row.cashOut ?? 0));
  const problem =
    totalIn !== totalOut
      ? "Not balanced"
      : unmatched.length || filled.some((row) => !row.name)
        ? "Match all players"
        : "";
  const ready =
    !problem &&
    valid.length === filled.length &&
    merged.length > 1 &&
    totalIn > 0;

  const update = (id: number, changes: Partial<Row>) =>
    setRows(rows.map((row) => (row.id === id ? { ...row, ...changes } : row)));

  function clear() {
    setRows(EMPTY);
    setDetails(blankDetails());
    setPickedGroup(false);
    setNotice("");
    setShowPayouts(false);
  }

  function runImport(event: FormEvent) {
    event.preventDefault();
    setNotice("");
    startImport(async () => {
      const ledger = await importLedger(message);
      if (ledger.error !== undefined) return setNotice(ledger.error);
      const { link, accounts } = ledger;
      if (details.links.includes(link)) return setNotice("Already imported.");
      const aliases = group
        ? group.aliases
        : groups.flatMap((other) => other.aliases);
      const added = accounts.map((account) => ({
        id: newId(),
        name:
          matchPlayer(account.nicknames, aliases, everyone) ??
          account.nicknames[0],
        isNew: false,
        buyIn: dollars(account.buyIn),
        cashOut: dollars(account.cashOut),
        nicknames: account.nicknames,
      }));
      // Names to check come first, then accounts of the same player together.
      added.sort(
        (a, b) =>
          Number(isKnown(a.name)) - Number(isKnown(b.name)) ||
          a.name.localeCompare(b.name),
      );
      setRows([...filled, ...added]);
      const start = ledger.start;
      const useStart =
        start &&
        (!details.time ||
          (details.playedAt && start.playedAt < details.playedAt));
      setDetails({
        ...details,
        ...(useStart ? start : {}),
        title:
          useStart && details.title === today.date
            ? formatDate(new Date(start.playedAt))
            : details.title,
        links: `${details.links} ${link}`.trim(),
      });
      setMessage("");
      const saved = games.find((other) => other.links.includes(link));
      if (saved) {
        const name = groups.find((g) => g.id === saved.groupId)?.name;
        setNotice(`Already saved as #${saved.number} in group “${name}”.`);
      }
    });
  }

  return (
    <div className="animate-fade">
      <PageHeader
        title={game ? `Edit #${game.number}` : "Calculator"}
        description={game ? game.title : "Work out who pays whom"}
      />
      <div className="grid items-start gap-x-12 lg:grid-cols-[1fr_16rem]">
        <div className="min-w-0 max-w-xl">
          {game ? (
            <div className="mb-6">
              <DetailsFields value={details} onChange={setDetails} />
            </div>
          ) : (
            <form onSubmit={runImport} className="mb-5">
              <div className="flex gap-2">
                <input
                  aria-label="PokerNow link or message"
                  placeholder="PokerNow link"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  className="field"
                />
                <button
                  type="submit"
                  disabled={!message.trim() || importing}
                  className="btn"
                >
                  {importing ? "Importing" : "Import"}
                </button>
              </div>
              {notice && (
                <p role="alert" className="mt-2 text-sm text-warn">
                  {notice}
                </p>
              )}
            </form>
          )}

          {unmatched.length > 0 && (
            <div className="mb-3 flex animate-fade items-center justify-between gap-3 rounded-xl border border-warn px-3 py-2 text-sm">
              <p>
                {unmatched.length === 1
                  ? "1 name needs a player. Pick one, or add it as new."
                  : `${unmatched.length} names need a player. Pick one for each, or add them as new.`}
              </p>
              {unmatched.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setRows(
                      rows.map((row) =>
                        isUnmatched(row) ? { ...row, isNew: true } : row,
                      ),
                    )
                  }
                  className="shrink-0 font-medium underline underline-offset-2"
                >
                  Add all
                </button>
              )}
            </div>
          )}

          <div className={`${COLUMNS} pb-1.5 text-xs text-muted`}>
            <span>Player</span>
            <span className="pr-2 text-right sm:pr-3">Buy-in</span>
            <span className="pr-1 text-right whitespace-nowrap sm:pr-3">
              Cash-out
            </span>
            <span className="text-right max-[440px]:hidden">P&L</span>
          </div>
          <ul className="space-y-1.5">
            {rows.map((row) => (
              <RowFields
                key={row.id}
                row={row}
                players={players}
                others={others}
                unmatched={isUnmatched(row)}
                merged={
                  row.name !== "" &&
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
        <div className="sticky bottom-0 z-10 -mx-6 mt-2 flex items-center gap-2 border-t border-line bg-bg px-6 sm:gap-4 py-3 sm:mx-0 sm:px-0 lg:top-20 lg:bottom-auto lg:mt-0 lg:flex-col lg:items-stretch lg:rounded-2xl lg:border lg:p-5">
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
            className="btn btn-primary h-11 max-[440px]:px-2 max-[440px]:text-xs"
          >
            {problem || "See payouts"}
          </button>
        </div>
      </div>

      {showPayouts && (
        <PayoutDialog
          game={game}
          players={merged}
          rows={valid}
          details={currentDetails}
          onDetails={(next) => {
            setPickedGroup(
              pickedGroup || next.groupId !== currentDetails.groupId,
            );
            setDetails(next);
          }}
          onClose={() => setShowPayouts(false)}
          onSaved={clear}
        />
      )}
    </div>
  );
}

function RowFields({
  row,
  players,
  others,
  unmatched,
  merged,
  onChange,
  onRemove,
}: {
  row: Row;
  players: string[];
  others: string[];
  unmatched: boolean;
  merged: boolean;
  onChange: (changes: Partial<Row>) => void;
  onRemove: () => void;
}) {
  const buyIn = parseMoney(row.buyIn);
  const cashOut = parseMoney(row.cashOut);
  const nicknames = row.nicknames.filter(
    (name) => nameKey(name) !== nameKey(row.name),
  );
  const status = merged ? "Merged" : row.isNew && "New player";
  const amount = (label: string, field: "buyIn" | "cashOut") => (
    <input
      aria-label={label}
      placeholder="0.00"
      inputMode="decimal"
      autoComplete="off"
      value={row[field]}
      aria-invalid={parseMoney(row[field]) === null}
      onChange={(event) => onChange({ [field]: event.target.value })}
      className="field h-9 px-1.5 text-right tabular-nums aria-invalid:border-loss sm:px-3"
    />
  );
  return (
    <li>
      <div className={COLUMNS}>
        <PlayerPicker
          name={row.name}
          unmatched={unmatched}
          players={players}
          others={others}
          onPick={(name, isNew) => onChange({ name, isNew })}
        />
        {amount("Buy-in", "buyIn")}
        {amount("Cash-out", "cashOut")}
        <span className="max-[440px]:col-span-3 max-[440px]:row-start-2 max-[440px]:empty:hidden text-right text-[11px] whitespace-nowrap tabular-nums sm:text-sm">
          {!isBlank(row) && buyIn !== null && cashOut !== null && (
            <>
              <span className="min-[440px]:hidden text-muted">P&L </span>
              <Amount cents={cashOut - buyIn} />
            </>
          )}
        </span>
        <button
          type="button"
          aria-label={`Remove ${row.name || "player"}`}
          onClick={onRemove}
          className="flex h-9 max-[440px]:col-start-4 max-[440px]:row-start-1 items-center justify-center text-muted hover:text-fg"
        >
          <X size={16} />
        </button>
      </div>
      {(unmatched || status || nicknames.length > 0) && (
        <p className="flex gap-2 px-3 pt-1 pb-0.5 text-xs text-muted">
          {unmatched ? (
            <>
              <span className="shrink-0 font-medium text-warn">No match</span>
              <button
                type="button"
                onClick={() => onChange({ isNew: true })}
                className="shrink-0 font-medium text-fg underline underline-offset-2"
              >
                Add as new player
              </button>
            </>
          ) : (
            status && (
              <span className="shrink-0 font-medium text-fg">{status}</span>
            )
          )}
          <span className="truncate">{nicknames.join(", ")}</span>
        </p>
      )}
    </li>
  );
}
