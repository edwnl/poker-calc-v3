import { request } from "node:https";
import { cents, type Expense, type Member, validExpense } from "./beem.ts";
import { type BeemTrace, Failure } from "./beem-trace.ts";
import { reserveBeemRequest } from "./db.ts";

const host = "coopers.letspay.com.au";
const group = "/groups/group/8c62a453-04e7-4b41-9d40-d416213944a5";
const scope =
  "openid offline_access https://coopers.letspay.com.au payment_methods.create payment_methods.read payment_methods.update payment_methods.delete gift_cards.read gift_cards.write wallet.read wallet.write profile.delete bpay.billers.read bpay.billers.write bpay.payments.read bpay.payments.write";
type Reply = { status: number; body: Record<string, unknown>; text?: string };
type Send = (
  path: string,
  headers: Record<string, string>,
  data?: string,
) => Promise<Reply>;
const unavailable = "Beem unavailable. Check the WireGuard connection.";
const uncertain =
  "Could not confirm the expense. Check GG in Beem before trying again.";

export { Failure };

// Only failed expense responses are eligible. Apply redaction before deriving
// either the short error shown on a payout or the longer history entry.
function safeResponse(reply: Reply, secrets: string[]) {
  const redact = (text: string) => {
    let clean = text
      .replace(/Bearer\s+[^\s"',]+/gi, "Bearer [redacted]")
      .replace(
        /(\b(?:[\w-]*token|password|secret|authorization|cookie|api[_-]?key)["']?\s*[:=]\s*["']?)[^\s&,"']+/gi,
        "$1[redacted]",
      );
    for (const secret of secrets)
      if (secret) clean = clean.replaceAll(secret, "[redacted]");
    return clean;
  };
  const json = JSON.stringify(
    reply.body,
    (key, value) => {
      if (
        /token|cookie|authorization|password|secret|api[_-]?key|private[_-]?key|^members$/i.test(
          key,
        )
      )
        return "[redacted]";
      return typeof value === "string" ? redact(value) : value;
    },
    2,
  );
  const body = JSON.parse(json);
  const text = reply.text === undefined ? json : redact(reply.text);
  const code =
    body.code ??
    body.error_code ??
    body.errorCode ??
    body.error?.code ??
    body.errors?.[0]?.code;
  const reason = [
    body.reason,
    body.error_description,
    body.error?.message,
    body.errors?.[0]?.message,
    body.errors?.[0],
    body.message,
    body.error,
    reply.text === undefined ? undefined : text,
  ].find((value) => typeof value === "string" && value.trim());
  return {
    body,
    reason: reason?.slice(0, 512),
    code:
      typeof code === "number" || typeof code === "string" ? code : undefined,
    response: text.length > 8192 ? `${text.slice(0, 8192)}\n[truncated]` : text,
  };
}

// The relay only passes TCP bytes. TLS and hostname verification stay here.
// A fresh socket per request also prevents pool reuse across tunnel restarts.
const send: Send = (path, headers, data) =>
  new Promise((resolve, reject) => {
    const compose = process.env.BEEM_IN_COMPOSE === "1";
    let connected = false;
    const req = request(
      {
        hostname: compose ? "beem-tunnel" : "127.0.0.1",
        port: compose ? 8443 : 18443,
        servername: host,
        agent: false,
        rejectUnauthorized: true,
        path,
        method: data ? "POST" : "GET",
        headers: { Host: host, ...headers },
        signal: AbortSignal.timeout(12000),
      },
      (res) => {
        let raw = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("error", fail);
        res.on("end", () => {
          let body = {};
          let text: string | undefined;
          try {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === "object") body = parsed;
            else text = raw;
          } catch {
            text = raw;
          }
          resolve({ status: res.statusCode ?? 502, body, text });
        });
      },
    );
    function fail(error: Error) {
      // Once TLS connects a POST may have reached Beem. Never replay a possible charge.
      reject(
        Object.assign(
          connected && path.endsWith("/expenses")
            ? new Failure(502, uncertain)
            : new Error(unavailable),
          { code: "code" in error ? error.code : "NETWORK" },
        ),
      );
    }
    req.on("socket", (socket) =>
      socket.once("secureConnect", () => {
        connected = true;
      }),
    );
    req.on("error", fail);
    req.end(data);
  });

export function beemClient(
  refreshToken: string,
  transport: Send,
  reserve: (expense: boolean) => Promise<number>,
  now = Date.now,
) {
  async function exchange(
    trace: BeemTrace | undefined,
    ...args: Parameters<Send>
  ) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const expense = args[0].endsWith("/expenses");
      const endpoint = expense
        ? "posting"
        : args[0] === group
          ? "checking"
          : "auth";
      for (;;) {
        const wait = await reserve(expense);
        if (!wait) break;
        trace?.add("throttle", { endpoint, wait });
        if (!expense)
          throw new Failure(
            429,
            `Beem request limit reached. Try again in ${wait}s.`,
          );
        await trace?.phase("limit", now() + wait * 1000);
        await new Promise((resolve) => setTimeout(resolve, wait * 1000));
      }
      await trace?.phase(endpoint);
      const start = now();
      let reply: Reply;
      try {
        reply = await transport(...args);
      } catch (error) {
        trace?.add("network failure", {
          endpoint,
          attempt: attempt + 1,
          ms: now() - start,
          code:
            error instanceof Error && "code" in error ? error.code : undefined,
        });
        if (error instanceof Failure) throw error;
        continue;
      }
      const failedExpense =
        expense &&
        (reply.status !== 200 ||
          typeof reply.body.id !== "string" ||
          !reply.body.id ||
          reply.body.amount !== JSON.parse(args[2] ?? "{}").amount);
      const details = failedExpense
        ? safeResponse(reply, [
            refreshToken,
            args[1].Authorization?.slice(7) ?? "",
          ])
        : undefined;
      trace?.add("response", {
        endpoint,
        attempt: attempt + 1,
        status: reply.status,
        ms: now() - start,
        ...(details
          ? {
              code: details.code,
              reason: details.reason,
              response: details.response,
            }
          : {}),
      });
      return details ? { status: reply.status, body: details.body } : reply;
    }
    throw new Failure(503, unavailable);
  }
  let refreshing: Promise<string> | undefined;
  let cached: { token: string; expires: number } | undefined;
  async function authenticate(trace?: BeemTrace) {
    const started = now();
    if (!refreshToken) throw new Failure(503, "Beem is not configured.");
    const { status, body } = await exchange(
      trace,
      "/v3/auth/token",
      { "Content-Type": "application/x-www-form-urlencoded" },
      new URLSearchParams({
        client_id: "rMfB27tqoDcQh3FE9xQ9Atuk5qUUEH5N",
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        scope,
      }).toString(),
    );
    if (
      status !== 200 ||
      typeof body.access_token !== "string" ||
      !body.access_token
    )
      throw new Failure(502, "Beem authentication failed.");
    if (typeof body.refresh_token === "string" && body.refresh_token)
      refreshToken = body.refresh_token;
    const ttl = Number(body.expires_in ?? 900);
    cached = { token: body.access_token, expires: started + ttl * 1000 };
    return cached.token;
  }
  async function refresh(trace?: BeemTrace) {
    if (cached && now() < cached.expires) return cached.token;
    if (refreshing) await trace?.phase("auth");
    refreshing ??= authenticate(trace).finally(() => {
      refreshing = undefined;
    });
    return refreshing;
  }

  async function api(path: string, trace?: BeemTrace, data?: string) {
    let token = await refresh(trace);
    const call = () =>
      exchange(
        trace,
        path,
        {
          Authorization: `Bearer ${token}`,
          "User-Agent":
            "it.beem.app/5.23.3+20235 release (Android API 34 14 google sdk_gphone64_x86_64)",
          "x-client-version": "5.23.3+20235",
          "x-client-type": "Android",
          ...(data
            ? { "Content-Type": "application/json; charset=UTF-8" }
            : {}),
        },
        data,
      );
    let response = await call();
    if (response.status === 401) {
      if (cached?.token === token) cached = undefined;
      token = await refresh(trace);
      response = await call();
      if (response.status === 401 && cached?.token === token)
        cached = undefined;
    }
    const { status, body } = response;
    if (status === 400 || status === 422) {
      if (Array.isArray(body.errors) && body.errors.length)
        throw new Failure(status, ...body.errors);
      throw new Failure(
        status,
        typeof body.message === "string" && body.message
          ? body.message
          : "Beem rejected the request. Check amounts and refresh GG mappings.",
      );
    }
    if (status !== 200)
      throw new Failure(
        502,
        data && status >= 500 ? uncertain : "Beem rejected the request.",
      );
    return body;
  }

  async function members(trace?: BeemTrace): Promise<Member[]> {
    const { members } = await api(group, trace);
    if (!Array.isArray(members)) throw new Failure(502, "Invalid GG response.");
    return members
      .filter(
        (m) =>
          typeof m?.id === "string" &&
          m.id &&
          typeof m.user?.id === "string" &&
          m.user.id &&
          typeof m.user.handle === "string" &&
          m.user.handle,
      )
      .map((m) => ({
        member_id: m.id,
        user_id: m.user.id,
        handle: m.user.handle,
      }));
  }
  async function split(expense: Expense, trace?: BeemTrace) {
    if (!validExpense(expense)) throw new Failure(422, "Invalid expense.");
    const { id, amount } = await api(
      `${group}/expenses`,
      trace,
      JSON.stringify(expense),
    );
    if (
      typeof id !== "string" ||
      !id ||
      !cents(amount) ||
      amount !== expense.amount
    )
      throw new Failure(502, uncertain);
    return { id, amount };
  }
  return { members, split };
}

const shared = globalThis as typeof globalThis & {
  pokerBeem?: ReturnType<typeof beemClient>;
};
shared.pokerBeem ??= beemClient(
  process.env.BEEM_REFRESH_TOKEN ?? "",
  send,
  reserveBeemRequest,
);
export const beem = shared.pokerBeem;
