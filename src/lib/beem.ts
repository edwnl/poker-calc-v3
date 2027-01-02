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

export type Directory = {
  revision: number;
  rows: (Member & { name: string })[];
};
export type Receipt = { to: string; id: string; amount: number };
export type PaymentEvent = {
  action: "sent" | "resolved" | "reopened" | "cancelled";
  mode?: "single" | "batch";
  to: string;
  amount: number;
  at?: number;
};
export type FailedPayment = {
  action: "failed";
  operation: "resolve" | "reopen" | "send";
  mode?: "single" | "batch";
  at: number;
  to?: string;
  amount?: number;
  traceId: string;
  error: string;
  status: number;
  httpStatus?: number;
  code?: string;
  response?: string;
  phase: string;
};
export type Activity = {
  stopping?: boolean;
  phase: "delay" | "limit" | "auth" | "checking" | "posting";
  until?: number;
  to: string;
  queue: string[];
};
export type Batch = {
  status: "ready" | "sending" | "sent" | "review";
  receipts: Receipt[];
  history?: PaymentEvent[];
  settlement?: string;
  updatedAt?: number;
  error?: string;
  resolved?: string[];
  active?: Activity;
  traceId?: string;
  failedTo?: string;
};
// Older receipts predate the event log. Don't invent timestamps for them.
export function paymentHistory(batch?: Batch): PaymentEvent[] {
  return (
    batch?.history ??
    batch?.receipts.map(({ to, amount }) => ({ action: "sent", to, amount })) ??
    []
  );
}
export type Progress = Omit<Batch, "settlement" | "updatedAt" | "history"> & {
  historyCount: number;
  total: number;
  legacy: boolean;
  outstanding: string[];
  missing: { to: string; names: string[] }[];
  serverTime: number;
  revision: number;
  version: string;
};
