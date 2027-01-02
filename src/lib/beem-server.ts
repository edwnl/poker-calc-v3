import { request } from "node:https";
import { cents, type Expense, type Member, validExpense } from "./beem.ts";
import { reserveBeemRequest } from "./db.ts";

const host = "coopers.letspay.com.au";
const group = "/groups/group/8c62a453-04e7-4b41-9d40-d416213944a5";
const scope =
  "openid offline_access https://coopers.letspay.com.au payment_methods.create payment_methods.read payment_methods.update payment_methods.delete gift_cards.read gift_cards.write wallet.read wallet.write profile.delete bpay.billers.read bpay.billers.write bpay.payments.read bpay.payments.write";
type Reply = { status: number; body: Record<string, unknown> };
type Send = (
  path: string,
  headers: Record<string, string>,
  data?: string,
) => Promise<Reply>;
const unavailable = "Beem unavailable. Check the WireGuard connection.";
const uncertain =
  "Could not confirm the expense. Check GG in Beem before trying again.";

export class Failure extends Error {
  status: number;
  errors: unknown[];
  constructor(status: number, ...errors: unknown[]) {
    super(String(errors[0]));
    this.status = status;
    this.errors = errors;
  }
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
          try {
            body = JSON.parse(raw) ?? {};
          } catch {
            /* Non-JSON failures still have a status. */
          }
          resolve({ status: res.statusCode ?? 502, body });
        });
      },
    );
    function fail() {
      // Once TLS connects a POST may have reached Beem. Never replay a possible charge.
      reject(
        connected && path.endsWith("/expenses")
          ? new Failure(502, uncertain)
          : new Error(unavailable),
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
  async function exchange(...args: Parameters<Send>) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const expense = args[0].endsWith("/expenses");
      for (;;) {
        const wait = await reserve(expense);
        if (!wait) break;
        if (!expense)
          throw new Failure(
            429,
            `Beem request limit reached. Try again in ${wait}s.`,
          );
        await new Promise((resolve) => setTimeout(resolve, wait * 1000));
      }
      try {
        return await transport(...args);
      } catch (error) {
        if (error instanceof Failure) throw error;
      }
    }
    throw new Failure(503, unavailable);
  }
  let refreshing: Promise<string> | undefined;
  let cached: { token: string; expires: number } | undefined;
  async function authenticate() {
    const started = now();
    if (!refreshToken) throw new Failure(503, "Beem is not configured.");
    const { status, body } = await exchange(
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
  async function refresh() {
    if (cached && now() < cached.expires) return cached.token;
    refreshing ??= authenticate().finally(() => {
      refreshing = undefined;
    });
    return refreshing;
  }

  async function api(path: string, data?: string) {
    let token = await refresh();
    const call = () =>
      exchange(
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
      token = await refresh();
      response = await call();
      if (response.status === 401 && cached?.token === token)
        cached = undefined;
    }
    const { status, body } = response;
    if (status === 422 && Array.isArray(body.errors))
      throw new Failure(422, ...body.errors);
    if (status !== 200)
      throw new Failure(
        502,
        data && status >= 500 ? uncertain : "Beem rejected the request.",
      );
    return body;
  }

  async function members(): Promise<Member[]> {
    const { members } = await api(group);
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
  async function split(expense: Expense) {
    if (!validExpense(expense)) throw new Failure(422, "Invalid expense.");
    const { id, amount } = await api(
      `${group}/expenses`,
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
