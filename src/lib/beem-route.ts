import { after } from "next/server";
import { isAdmin } from "./auth";
import { gameRequest, manageMembers } from "./beem-games";
import { Failure } from "./beem-server";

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
    if (!body || typeof body !== "object")
      return Response.json({ errors: ["Invalid request."] }, { status: 400 });
    try {
      return Response.json(
        operation === "lookup"
          ? await manageMembers(body)
          : await gameRequest(body, after),
      );
    } catch (error) {
      const failure =
        error instanceof Failure
          ? error
          : new Failure(
              503,
              "Could not complete request. Refresh to check status.",
            );
      return Response.json(
        { errors: failure.errors },
        { status: failure.status },
      );
    }
  };
}
