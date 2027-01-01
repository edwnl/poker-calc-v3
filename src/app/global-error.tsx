"use client";

import "./globals.css";

export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en-AU">
      <body className="grid min-h-dvh place-content-center justify-items-center gap-6">
        <title>Poker</title>
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <button type="button" onClick={retry} className="btn">
          Try again
        </button>
      </body>
    </html>
  );
}
