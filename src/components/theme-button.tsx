"use client";

import { Moon, Sun } from "lucide-react";
import { remember } from "@/lib/remember";

/** Switches theme. Picking the system's own theme follows the system again. */
export function ThemeButton() {
  function toggle() {
    const root = document.documentElement;
    const system = matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
    const next = (root.dataset.theme ?? system) === "dark" ? "light" : "dark";
    if (next === system) {
      delete root.dataset.theme;
      remember("theme", "");
    } else {
      root.dataset.theme = next;
      remember("theme", next);
    }
  }

  return (
    <button
      type="button"
      aria-label="Switch between light and dark mode"
      title="Switch theme"
      onClick={toggle}
      className="rounded-lg p-3 text-muted hover:bg-soft hover:text-fg sm:p-2"
    >
      <Moon size={16} className="dark:hidden" />
      <Sun size={16} className="hidden dark:block" />
    </button>
  );
}
