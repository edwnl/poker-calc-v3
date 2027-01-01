import NextLink from "next/link";
import type { ComponentProps } from "react";
import { navigate } from "@/lib/navigation";

/** A link that switches pages in the browser, without asking the server. */
export function Link(
  props: Omit<ComponentProps<typeof NextLink>, "href"> & { href: string },
) {
  return (
    <NextLink
      {...props}
      prefetch={false}
      onNavigate={(event) => {
        event.preventDefault();
        navigate(props.href);
      }}
    />
  );
}
