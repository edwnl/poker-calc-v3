import { after } from "next/server";
import { isAdmin } from "./auth";
import { gameRequest, manageMembers } from "./beem-games";
import { BeemTrace, Failure } from "./beem-trace";

export function endpoint(operation: "lookup" | "split") {
  return async function handle(request: Request) {
    if (!(await isAdmin()))
      return Response.json({ errors: ["Sign in as admin."] }, { status: 401 });
    if (
      request.headers.get("content-type")?.split(";")[0].trim() !==
        "application/json" ||
      request.headers.get("sec-fetch-site") === "cross-site"
    )
      return Response.json(
        { errors: ["Expected same-site JSON."] },
        { status: 403 },
      );
    const body = await request.json().catch(() => null);
    const trace = new BeemTrace();
    trace.add(operation, {
      action:
        typeof body?.action === "string" ? body.action.slice(0, 20) : undefined,
      gameId:
        typeof body?.gameId === "string" ? body.gameId.slice(0, 64) : undefined,
    });
    try {
      if (!body || typeof body !== "object")
        throw new Failure(400, "Invalid request.");
      return Response.json(
        operation === "lookup"
          ? await manageMembers(body, trace)
          : await gameRequest(body, after, trace),
      );
    } catch (error) {
      const failure = await trace.fail(error);
      return Response.json(
        { errors: failure.errors, traceId: trace.id },
        { status: failure.status },
      );
    }
  };
}
