import type { ReactNode } from "react";
import type { GameDetails } from "@/app/actions";
import { useApp } from "./app";

/** Everything about a game except its players. */
export function DetailsFields({
  value,
  onChange,
}: {
  value: GameDetails;
  onChange: (value: GameDetails) => void;
}) {
  const { groups } = useApp();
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
            onChange={(event) =>
              onChange({ ...value, day: event.target.value })
            }
            required
            className="field"
          />
        </Field>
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
