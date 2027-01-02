import { isAdmin } from "./auth";
import { beem } from "./beem-server";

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
    return beem(operation, operation === "lookup" ? body?.handle : body);
  };
}
