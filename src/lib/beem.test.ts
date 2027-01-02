import assert from "node:assert/strict";
import test from "node:test";
import { randomShares, validExpense } from "./beem.ts";
import { beemClient } from "./beem-server.ts";

const expense = {
  amount: 5,
  message: "Tea",
  payee_member_id: "a",
  payer_members: [{ payer_member_id: "b", amount: 1 }],
};
const members = ["a", "b"].map((id) => ({
  id,
  user: { id: `user-${id}`, handle: id.toUpperCase() },
}));
const auth = { status: 200, body: { access_token: "access" } };

test("positive whole cents, distinct participants and nonnegative remainder", () => {
  assert.ok(validExpense(expense));
  for (const amount of [0, -1, 0.5, 6, NaN, "1", Number.MAX_SAFE_INTEGER + 1])
    assert.ok(
      !validExpense({
        ...expense,
        payer_members: [{ payer_member_id: "b", amount }],
      }),
    );
  assert.ok(!validExpense({ ...expense, payee_member_id: "b" }));
  assert.ok(
    !validExpense({
      ...expense,
      payer_members: expense.payer_members.concat(expense.payer_members),
    }),
  );
  assert.ok(!validExpense({ ...expense, payer_members: [] }));
  assert.ok(validExpense({ ...expense, amount: 1 }));
});

test("random split allows more than 12 payers and leaves the balance with the payee", () => {
  assert.throws(() => randomShares(12, 13));
  for (const total of [13, 14, 100, 9999]) {
    const shares = randomShares(total, 13);
    assert.equal(shares.length, 13);
    assert.ok(shares.every((n) => Number.isInteger(n) && n >= 1));
    assert.ok(shares.reduce((a, b) => a + b) <= total);
  }
});

test("lookup refetches GG, matches case-insensitively and returns only the matching identity", async () => {
  let calls = 0;
  const api = beemClient("secret", async (path, headers, data) => {
    if (path === "/v3/auth/token") {
      assert.equal(new URLSearchParams(data).get("refresh_token"), "secret");
      return auth;
    }
    assert.equal(headers.Authorization, "Bearer access");
    assert.equal(headers["x-client-type"], "Android");
    return { status: 200, body: { members: calls++ ? members : [] } };
  });
  assert.equal((await api("lookup", "a")).status, 404);
  assert.deepEqual(await (await api("lookup", " @a ")).json(), {
    member_id: "a",
    handle: "A",
    user_id: "user-a",
  });
});

test("validates current membership, strips extra fields, retries a 401 once and confirms expense", async () => {
  let posts = 0,
    tokens = 0;
  const api = beemClient("secret", async (path, headers, data) => {
    if (path.endsWith("/token"))
      return { status: 200, body: { access_token: String(++tokens) } };
    if (!data) return { status: 200, body: { members } };
    assert.ok(path.endsWith("/expenses"));
    assert.equal(headers.Authorization, `Bearer ${tokens}`);
    assert.deepEqual(JSON.parse(data), expense);
    return ++posts === 1
      ? { status: 401, body: {} }
      : { status: 200, body: { id: "receipt", amount: 5, private: true } };
  });
  assert.equal(
    (await api("split", { ...expense, payee_member_id: "absent" })).status,
    422,
  );
  assert.equal(posts, 0);
  assert.deepEqual(
    await (await api("split", { ...expense, extra: true })).json(),
    { id: "receipt", amount: 5 },
  );
  assert.equal(posts, 2);
  assert.equal(tokens, 3);
});

test("network failure retries once, then fails closed without leaking details", async () => {
  let attempts = 0;
  const api = beemClient("secret", async () => {
    attempts++;
    throw new Error("sensitive");
  });
  const response = await api("lookup", "A");
  assert.equal(response.status, 503);
  assert.equal(attempts, 2);
  assert.doesNotMatch(await response.text(), /secret|sensitive/);
});

test("surfaces validation errors and requires a receipt", async () => {
  for (const status of [422, 200]) {
    const api = beemClient("secret", async (path, _headers, data) => {
      if (path.endsWith("/token")) return auth;
      if (!data) return { status: 200, body: { members } };
      return { status, body: { errors: ["invalid payer"] } };
    });
    const response = await api("split", expense);
    assert.equal(response.status, status === 422 ? 422 : 502);
    if (status === 422)
      assert.deepEqual(await response.json(), { errors: ["invalid payer"] });
  }
});
