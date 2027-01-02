import assert from "node:assert/strict";
import test from "node:test";
import { validExpense } from "./beem.ts";
import { beemClient, Failure } from "./beem-server.ts";
import { BeemTrace } from "./beem-trace.ts";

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

const allow = async () => 0;
test("reports throttling separately from posting and keeps tokens out of trace events", async () => {
  const trace = new BeemTrace();
  const phases: string[] = [];
  trace.onPhase = async (phase) => {
    phases.push(phase);
  };
  let wait = true;
  const api = beemClient(
    "private-refresh",
    async (path) =>
      path.endsWith("token")
        ? { status: 200, body: { access_token: "private-bearer" } }
        : { status: 200, body: { amount: 5, id: "fixture" } },
    async (expense) => {
      if (expense && wait) {
        wait = false;
        return 0.01;
      }
      return 0;
    },
  );
  await api.split(expense, trace);
  assert.deepEqual(phases, ["auth", "limit", "posting"]);
  assert.doesNotMatch(
    JSON.stringify(trace.events),
    /private-refresh|private-bearer|Authorization/,
  );
});
test("concurrent calls share a token until expiry but always reload members", async () => {
  let time = 0,
    tokens = 0,
    gets = 0;
  const api = beemClient(
    "secret",
    async (path, headers, data) => {
      if (path.endsWith("token")) {
        assert.equal(new URLSearchParams(data).get("refresh_token"), "secret");
        tokens++;
        return auth;
      }
      assert.equal(headers.Authorization, "Bearer access");
      gets++;
      return { status: 200, body: { members } };
    },
    allow,
    () => time,
  );
  const [people] = await Promise.all([api.members(), api.members()]);
  assert.deepEqual(people[0], {
    member_id: "a",
    handle: "A",
    user_id: "user-a",
  });
  time = 899999;
  await api.members();
  assert.equal(tokens, 1);
  time++;
  await api.members();
  assert.equal(tokens, 2);
  assert.equal(gets, 4);
});

test("401 refreshes once and every call counts against the limit", async () => {
  let posts = 0,
    tokens = 0;
  const calls: boolean[] = [];
  const api = beemClient(
    "secret",
    async (path, headers, data) => {
      if (path.endsWith("/token"))
        return { status: 200, body: { access_token: String(++tokens) } };
      assert.equal(headers.Authorization, `Bearer ${tokens}`);
      assert.deepEqual(JSON.parse(data ?? ""), expense);
      return ++posts === 1
        ? { status: 401, body: {} }
        : { status: 200, body: { id: "receipt", amount: 5 } };
    },
    async (expense) => {
      calls.push(expense);
      return 0;
    },
  );
  assert.deepEqual(await api.split(expense), { id: "receipt", amount: 5 });
  assert.deepEqual(calls, [false, true, false, true]);
});

test("network retry is limited and throttling blocks transport", async () => {
  let calls = 0;
  const transport = async () => {
    calls++;
    throw new Error("sensitive");
  };
  await assert.rejects(
    beemClient("secret", transport, allow).members(),
    /WireGuard/,
  );
  assert.equal(calls, 2);
  await assert.rejects(
    beemClient("secret", transport, async () => 5).members(),
    /5s/,
  );
  assert.equal(calls, 2);
});

test("validation errors and missing receipts never count as success", async () => {
  for (const status of [400, 422, 200]) {
    const api = beemClient(
      "secret",
      async (path) =>
        path.endsWith("token")
          ? auth
          : { status, body: { errors: ["invalid payer"] } },
      allow,
    );
    await assert.rejects(
      api.split(expense),
      (e) =>
        e instanceof Failure && e.status === (status === 200 ? 502 : status),
    );
  }
});
