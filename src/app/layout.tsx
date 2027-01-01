import type { Metadata } from "next";
import { Poppins } from "next/font/google";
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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-AU" className={`${poppins.variable} antialiased`}>
      <body className="mx-auto min-h-dvh max-w-2xl px-4 pb-16 font-sans sm:px-6">
        {children}
      </body>
    </html>
  );
}
