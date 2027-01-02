export type Member = { member_id: string; user_id: string; handle: string };
export type Expense = {
  amount: number;
  message: string;
  payee_member_id: string;
  payer_members: { payer_member_id: string; amount: number }[];
};

export function cents(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function randomShares(total: number, count: number) {
  if (!cents(total) || !cents(count) || total < count)
    throw new Error("Allow at least one cent per payer.");
  // Random weights include the person who paid. Rounding stays with them.
  const weights = Array.from(
    { length: count + 1 },
    () => Math.random() + Number.EPSILON,
  );
  const sum = weights.reduce((a, b) => a + b);
  return weights
    .slice(1)
    .map((w) => 1 + Math.floor(((total - count) * w) / sum));
}

export function validExpense(value: unknown): value is Expense {
  if (!value || typeof value !== "object") return false;
  const { amount, message, payee_member_id, payer_members } = value as Expense;
  if (
    !cents(amount) ||
    typeof message !== "string" ||
    !message.trim() ||
    typeof payee_member_id !== "string" ||
    !payee_member_id ||
    !Array.isArray(payer_members) ||
    !payer_members.length
  )
    return false;
  let remaining = amount;
  const seen = new Set([payee_member_id]);
  for (const payer of payer_members) {
    const id = payer?.payer_member_id;
    if (
      typeof id !== "string" ||
      !id ||
      seen.has(id) ||
      !cents(payer.amount) ||
      payer.amount > remaining
    )
      return false;
    seen.add(id);
    remaining -= payer.amount;
  }
  return true;
}
