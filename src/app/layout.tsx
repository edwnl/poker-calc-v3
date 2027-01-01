import type { Metadata } from "next";
import { Poppins } from "next/font/google";
import { cookies } from "next/headers";
import { App } from "@/components/app";
import { isAdmin } from "@/lib/auth";
import { backupStatus, formatDate, getData } from "@/lib/db";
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
  const remembered = (await cookies()).get("group")?.value;
  const data = await getData();
  return (
    <html lang="en-AU" className={`${poppins.variable} antialiased`}>
      <body className="min-h-dvh font-sans">
        <App
          {...data}
          admin={await isAdmin()}
          backup={backupStatus()}
          remembered={remembered}
          today={formatDate(new Date())}
        />
        {children}
      </body>
    </html>
  );
}
