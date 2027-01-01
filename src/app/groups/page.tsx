import type { Metadata } from "next";
import Link from "next/link";
import { GroupForm } from "@/components/group-form";
import { isAdmin } from "@/lib/auth";
import { backupStatus, getGroups } from "@/lib/db";

export const metadata: Metadata = { title: "Groups" };

const BACKUP = {
  ok: "Cloud backup is up to date",
  failing: "Cloud backup is failing",
  off: "Cloud backup is off",
};

export default async function GroupsPage() {
  const admin = await isAdmin();
  const groups = await getGroups();
  return (
    <>
      <h1 className="mt-4 mb-6 text-2xl font-semibold">Groups</h1>
      <ul className="divide-y divide-line border-y border-line">
        {groups.map((group) => (
          <li key={group._id}>
            <Link
              href={`/groups/${group._id}`}
              className="flex items-center justify-between gap-4 py-4 hover:bg-soft"
            >
              <span className="truncate font-medium">{group.name}</span>
              <span className="shrink-0 text-sm text-muted">
                {group.games} {group.games === 1 ? "game" : "games"}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {admin && (
        <>
          <div className="mt-6">
            <GroupForm />
          </div>
          <p className="mt-10 text-center text-xs text-muted">
            {BACKUP[backupStatus()]}
          </p>
        </>
      )}
    </>
  );
}
