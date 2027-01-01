import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getGroups } from "@/lib/db";

/** Opens the group that played most recently. */
export default async function Home() {
  await connection();
  const [group] = await getGroups();
  redirect(group ? `/groups/${group._id}` : "/groups");
}
