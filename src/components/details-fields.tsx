import { type ReactNode, useState } from "react";
import type { GameDetails } from "@/app/actions";
import { formatDate } from "@/lib/game-time";
import { firstHand } from "@/lib/pokernow";
import { useApp } from "./app";

/** Everything about a game except its players. */
export function DetailsFields({
  value,
  onChange,
}: {
  value: GameDetails;
  onChange: (value: GameDetails) => void;
}) {
  const { groups, today } = useApp();
  const [notice, setNotice] = useState("");
  return (
    <div className="@container">
      <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
        <Field label="Title">
          <input
            value={value.title}
            onChange={(event) =>
              onChange({ ...value, title: event.target.value })
            }
            maxLength={100}
            required
            className="field"
          />
        </Field>
        <Field label="Group">
          <select
            value={value.groupId}
            onChange={(event) =>
              onChange({ ...value, groupId: event.target.value })
            }
            className="field"
          >
            {groups.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Date">
          <input
            type="date"
            value={value.day}
            onChange={(event) => {
              setNotice("");
              onChange({
                ...value,
                day: event.target.value,
                playedAt: undefined,
              });
            }}
            required
            className="field"
          />
        </Field>
        <Field label="Time (Sydney)">
          <input
            type="time"
            value={value.time}
            onChange={(event) => {
              setNotice("");
              onChange({
                ...value,
                time: event.target.value,
                playedAt: undefined,
              });
            }}
            className="field"
          />
        </Field>
        <div className="col-span-2">
          <Field label="PokerNow link">
            <input
              value={value.links}
              onChange={(event) =>
                onChange({ ...value, links: event.target.value })
              }
              inputMode="url"
              placeholder="None"
              className="field"
            />
          </Field>
        </div>
        <div className="col-span-2 self-end text-xs text-muted">
          <label className="relative inline-block py-1 text-fg underline underline-offset-2 focus-within:ring-2">
            Import time from Poker Now log (.csv)
            <input
              type="file"
              accept=".csv,text/csv"
              className="absolute inset-0 w-full cursor-pointer opacity-0"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                const start = firstHand(await file.text().catch(() => ""));
                if (!start)
                  return setNotice(
                    "Could not find the first hand. Enter the time manually.",
                  );
                onChange({
                  ...value,
                  ...start,
                  title:
                    value.title === today.date
                      ? formatDate(new Date(start.playedAt))
                      : value.title,
                });
                setNotice("First hand time imported.");
              }}
            />
          </label>
          <p role="status">
            {notice ||
              (!value.time && "Leave time blank to use the time of saving.")}
          </p>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the field is the child
    <label className="min-w-0 text-xs text-muted">
      {label}
      <span className="mt-1 block text-fg">{children}</span>
    </label>
  );
}
