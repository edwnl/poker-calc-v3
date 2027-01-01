"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="py-24 text-center">
      <h1 className="mb-6 text-xl font-semibold">Something went wrong</h1>
      <button type="button" onClick={reset} className="btn">
        Try again
      </button>
    </div>
  );
}
