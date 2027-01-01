"use client";

import { useActionState } from "react";
import { login } from "../actions";

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, null);
  return (
    <form action={action} className="mx-auto max-w-xs space-y-3 py-24">
      <h1 className="mb-6 text-2xl font-semibold">Admin</h1>
      <input
        type="password"
        name="password"
        aria-label="Password"
        placeholder="Password"
        autoComplete="current-password"
        required
        className="field"
      />
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary w-full"
      >
        Sign in
      </button>
      <p role="alert" className="text-center text-sm">
        {state?.error}
      </p>
    </form>
  );
}
