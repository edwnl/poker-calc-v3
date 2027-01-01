"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function GroupTabs({ base }: { base: string }) {
  const onGames = usePathname().startsWith(`${base}/games`);
  const tabs = [
    { label: "Standings", href: base, active: !onGames },
    { label: "Games", href: `${base}/games`, active: onGames },
  ];
  return (
    <nav className="mb-6 flex gap-6 border-b border-line text-sm">
      {tabs.map((tab) => (
        <Link
          key={tab.label}
          href={tab.href}
          aria-current={tab.active ? "page" : undefined}
          className={`-mb-px border-b-2 py-3 ${
            tab.active
              ? "border-fg font-medium"
              : "border-transparent text-muted hover:text-fg"
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
