"use client";

import { useActionState } from "react";
import { saveGroup } from "@/app/actions";

/** Adds a group, or renames the one it is given. */
export function GroupForm({ group }: { group?: { id: string; name: string } }) {
  const [state, action, pending] = useActionState(saveGroup, null);
  return (
    <form action={action}>
      <div className="flex gap-2">
        {group && <input type="hidden" name="id" value={group.id} />}
        <input
          name="name"
          aria-label="Group name"
          placeholder="New group"
          defaultValue={group?.name}
          maxLength={100}
          required
          className="field"
        />
        <button type="submit" disabled={pending} className="btn">
          {group ? "Rename" : "Add"}
        </button>
      </div>
      {state && (
        <p role="alert" className="mt-2 text-sm">
          {state.error}
        </p>
      )}
    </form>
  );
}
