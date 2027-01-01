import type { Metadata } from "next";
import { Poppins } from "next/font/google";
import Link from "next/link";
import { isAdmin } from "@/lib/auth";
import { logout } from "./actions";
import "./globals.css";

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: { default: "Poker", template: "%s · Poker" },
  description: "Poker results and payouts",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-AU" className={`${poppins.variable} antialiased`}>
      <body className="mx-auto min-h-dvh max-w-2xl px-4 pb-16 font-sans sm:px-6">
        <header className="flex h-16 items-center justify-between text-sm">
          <Link href="/" className="font-semibold">
            ♠&#xFE0E; Poker
          </Link>
          {(await isAdmin()) ? (
            <form action={logout}>
              <button type="submit" className="py-2 text-muted hover:text-fg">
                Sign out
              </button>
            </form>
          ) : (
            <Link href="/login" className="py-2 text-muted hover:text-fg">
              Admin
            </Link>
          )}
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
