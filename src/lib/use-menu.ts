import { useEffect, useRef, useState } from "react";

/** State for a menu that closes on Escape or a press outside `ref`. */
export function useMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      const outside = !ref.current?.contains(event.target as Node);
      const escaped = event instanceof KeyboardEvent && event.key === "Escape";
      if (escaped || (outside && event.type !== "keydown")) setOpen(false);
    };
    document.addEventListener("focusin", close);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("focusin", close);
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return { open, setOpen, ref };
}
