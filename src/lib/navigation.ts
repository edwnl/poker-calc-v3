// Moves around without asking the server for anything. Next.js picks these
// changes up in usePathname and useSearchParams, so back and reload still work.

/** Whether closing a popup can go back, or has to stay on this entry. */
let openedHere = false;

export function navigate(href: string) {
  openedHere = false;
  window.history.pushState(null, "", href);
  window.scrollTo(0, 0);
}

/** Popups live in the address, so they can be shared and closed with back. */
export function openPopup(kind: "player" | "game", value: string) {
  const { pathname, search } = window.location;
  const href = `${pathname}?${new URLSearchParams({ [kind]: value })}`;
  if (search) {
    window.history.replaceState(null, "", href);
  } else {
    openedHere = true;
    window.history.pushState(null, "", href);
  }
}

export function closePopup() {
  if (openedHere) {
    openedHere = false;
    window.history.back();
  } else {
    window.history.replaceState(null, "", window.location.pathname);
  }
}
