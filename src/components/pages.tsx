"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

const sizes = [10, 15, 25, 50, 0]; // Zero means unlimited.

export function usePages<T>(items: T[], filterKey = "") {
  const [limit, setLimit] = useState(15);
  const size = limit || Math.max(items.length, 1);
  const [previousFilter, setPreviousFilter] = useState(filterKey);
  const [page, setPage] = useState(0);
  if (previousFilter !== filterKey) {
    setPreviousFilter(filterKey);
    setPage(0);
  }
  const last = Math.max(Math.ceil(items.length / size) - 1, 0);
  const current = Math.min(page, last);
  const start = current * size;
  const shown = items.slice(start, start + size);

  function turnTo(next: number, button: HTMLElement) {
    setPage(next);
    // Keep the player history visible inside its scrollable dialog.
    const dialog = button.closest("dialog");
    if (dialog)
      button.closest("nav")?.parentElement?.scrollIntoView({ block: "start" });
    else window.scrollTo(0, 0);
  }

  const button = "rounded-lg p-3 hover:bg-soft disabled:opacity-30";
  const pager = items.length > 0 && (
    <nav
      aria-label="Pages"
      className="flex items-center flex-wrap justify-end gap-1 pt-3 text-xs text-muted tabular-nums"
    >
      <label className="mr-auto flex items-center gap-1">
        <span>
          <span className="hidden min-[360px]:inline sm:hidden">Rows</span>
          <span className="hidden sm:inline">Rows per page</span>
        </span>
        <select
          aria-label="Rows per page"
          className="h-10 rounded-lg border border-line bg-bg px-1 text-fg"
          value={limit}
          onChange={(event) => {
            setLimit(Number(event.target.value));
            turnTo(0, event.currentTarget);
          }}
        >
          {sizes.map((n) => (
            <option key={n} value={n}>
              {n || "Unlimited"}
            </option>
          ))}
        </select>
      </label>
      <span aria-live="polite">
        {start + 1}–{start + shown.length} of {items.length}
      </span>
      {last > 0 && (
        <>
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
        </>
      )}
    </nav>
  );
  return { shown, pager, toFirstPage: () => setPage(0) };
}
