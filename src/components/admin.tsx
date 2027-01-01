"use client";

import { type FormEvent, useState, useTransition } from "react";
import { login, logout } from "@/app/actions";
import { useApp } from "./app";
import { Dialog } from "./dialog";

const BACKUP = {
  ok: "Cloud backup is up to date.",
  failing: "Cloud backup is failing. It retries every minute.",
  off: "Cloud backup is off.",
};

export function Admin() {
  const { admin, backup } = useApp();
  const [open, setOpen] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get("password");
    startTransition(async () => {
      const correct = await login(String(password));
      setWrong(!correct);
      if (correct) setOpen(false);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`rounded-lg px-2 py-1.5 text-sm hover:text-fg ${
          admin ? "font-medium" : "text-muted"
        }`}
      >
        Admin
      </button>
      {open && (
        <Dialog title="Admin" size="sm:max-w-sm" onClose={() => setOpen(false)}>
          {admin ? (
            <div className="space-y-4">
              <p className="text-sm text-muted">{BACKUP[backup]}</p>
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    await logout();
                    setOpen(false);
                  })
                }
                className="btn w-full"
              >
                Sign out
              </button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-3">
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
              {wrong && (
                <p role="alert" className="text-center text-sm">
                  Wrong password.
                </p>
              )}
            </form>
          )}
        </Dialog>
      )}
    </>
  );
}
