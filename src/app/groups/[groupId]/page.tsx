import Link from "next/link";
import { notFound } from "next/navigation";
import { Sparkline } from "@/components/chart";
import { GroupForm } from "@/components/group-form";
import { isAdmin } from "@/lib/auth";
import { getGames, getGroup } from "@/lib/db";
import { signedMoney, standings } from "@/lib/poker";

export default async function StandingsPage({
  params,
}: PageProps<"/groups/[groupId]">) {
  const { groupId } = await params;
  const group = (await getGroup(groupId)) ?? notFound();
  const players = standings(await getGames(groupId));
  return (
    <>
      {!players.length && (
        <p className="py-16 text-center text-muted">No games yet</p>
      )}
      <ol className="divide-y divide-line">
        {players.map(({ rank, name, total, history }) => (
          <li key={name}>
            <Link
              href={`/groups/${groupId}/players/${encodeURIComponent(name)}`}
              className="flex items-center gap-3 py-3 hover:bg-soft"
            >
              <span className="w-6 shrink-0 text-sm text-muted tabular-nums">
                {rank}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{name}</span>
                <span className="text-xs text-muted">
                  {history.length} {history.length === 1 ? "game" : "games"}
                </span>
              </span>
              <Sparkline totals={history.map((game) => game.total)} />
              <span
                className={`w-28 shrink-0 text-right tabular-nums ${
                  total < 0 ? "text-muted" : "font-medium"
                }`}
              >
                {signedMoney(total)}
              </span>
            </Link>
          </li>
        ))}
      </ol>
      {(await isAdmin()) && (
        <div className="mt-10">
          <GroupForm
            key={group.name}
            group={{ id: groupId, name: group.name }}
          />
        </div>
      )}
    </>
  );
}
