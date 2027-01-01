import type { Metadata } from "next";
import { Poppins } from "next/font/google";
import { cookies } from "next/headers";
import { App } from "@/components/app";
import { isAdmin } from "@/lib/auth";
import { backupStatus, formatDate, formatDay, getData } from "@/lib/db";
import "./globals.css";

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  description: "Poker results and payouts",
  robots: { index: false, follow: false },
};

/** Loads the data once. The app then handles every page in the browser. */
export default async function RootLayout({ children }: LayoutProps<"/">) {
  const store = await cookies();
  const theme = store.get("theme")?.value; // unset follows the system
  const admin = await isAdmin();
  const { archive, ...data } = await getData();
  return (
    <html
      lang="en-AU"
      data-theme={theme}
      className={`${poppins.variable} antialiased`}
    >
      <body className="min-h-dvh font-sans">
        <App
          {...data}
          admin={admin}
          archive={admin ? archive : []}
          backup={backupStatus()}
          remembered={store.get("group")?.value}
          today={{ date: formatDate(new Date()), day: formatDay(new Date()) }}
        />
        {children}
      </body>
    </html>
  );
}
