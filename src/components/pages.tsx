"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

/** Splits a long list. Short ones show no controls. */
export function usePages<T>(items: T[], size: number) {
  const [page, setPage] = useState(0);
  const last = Math.max(Math.ceil(items.length / size) - 1, 0);
  const current = Math.min(page, last);
  const start = current * size;
  const shown = items.slice(start, start + size);

  function turnTo(next: number, button: HTMLElement) {
    setPage(next);
    // Starts the new page from its top, except for lists inside popups.
    if (!button.closest("dialog")) window.scrollTo(0, 0);
  }

  const button = "rounded-lg p-2 hover:bg-soft disabled:opacity-30";
  const pager = last > 0 && (
    <nav
      aria-label="Pages"
      className="flex items-center justify-end gap-1 pt-3 text-xs text-muted tabular-nums"
    >
      <span className="mr-2">
        {start + 1}–{start + shown.length} of {items.length}
      </span>
      <button
        type="button"
        aria-label="Previous page"
        disabled={current === 0}
        onClick={(event) => turnTo(current - 1, event.currentTarget)}
        className={button}
      >
        <ChevronLeft size={16} />
      </button>
      <button
        type="button"
        aria-label="Next page"
        disabled={current === last}
        onClick={(event) => turnTo(current + 1, event.currentTarget)}
        className={button}
      >
        <ChevronRight size={16} />
      </button>
    </nav>
  );
  return { shown, pager, toFirstPage: () => setPage(0) };
}
