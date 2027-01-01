import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";

const COOKIE = "admin";
const MAX_AGE = 30 * 24 * 60 * 60;

const password = () => process.env.ADMIN_PASSWORD ?? "";

/** Changing the password signs everyone out. */
const sign = (expires: string) =>
  createHmac("sha256", password()).update(expires).digest("hex");

const equal = (a: string, b: string) => {
  const hash = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(hash(a), hash(b));
};

export async function isAdmin() {
  const value = (await cookies()).get(COOKIE)?.value ?? "";
  const [expires, signature = ""] = value.split(".");
  return (
    password() !== "" &&
    Number(expires) > Date.now() &&
    equal(signature, sign(expires))
  );
}

export async function signIn(attempt: string) {
  if (!password() || !equal(attempt, password())) {
    await new Promise((resolve) => setTimeout(resolve, 1_000)); // slow guessing
    return false;
  }
  const expires = String(Date.now() + MAX_AGE * 1_000);
  const https = (await headers()).get("x-forwarded-proto")?.startsWith("https");
  (await cookies()).set(COOKIE, `${expires}.${sign(expires)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: Boolean(https),
    maxAge: MAX_AGE,
    path: "/",
  });
  return true;
}

export async function signOut() {
  (await cookies()).delete(COOKIE);
}
