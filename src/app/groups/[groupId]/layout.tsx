import { ChevronsUpDown, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GroupTabs } from "@/components/group-tabs";
import { isAdmin } from "@/lib/auth";
import { getGroup } from "@/lib/db";

export async function generateMetadata({
  params,
}: LayoutProps<"/groups/[groupId]">): Promise<Metadata> {
  const group = await getGroup((await params).groupId);
  const name = group?.name ?? "Group";
  return { title: { default: name, template: `%s · ${name}` } };
}

export default async function GroupLayout({
  params,
  children,
}: LayoutProps<"/groups/[groupId]">) {
  const { groupId } = await params;
  const group = await getGroup(groupId);
  if (!group) notFound();
  const base = `/groups/${groupId}`;
  return (
    <>
      <div className="mt-4 mb-5 flex items-center justify-between gap-4">
        <Link
          href="/groups"
          aria-label={`${group.name}, change group`}
          className="flex min-w-0 items-center gap-2 text-2xl font-semibold"
        >
          <span className="truncate">{group.name}</span>
          <ChevronsUpDown size={18} className="shrink-0 text-muted" />
        </Link>
        {(await isAdmin()) && (
          <Link href={`${base}/games/new`} className="btn btn-primary">
            <Plus size={16} />
            New game
          </Link>
        )}
      </div>
      <GroupTabs base={base} />
      {children}
    </>
  );
}
