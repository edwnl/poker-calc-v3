/** Connects, restores and backs up when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { backup } = await import("./lib/db");
  await backup();
}
