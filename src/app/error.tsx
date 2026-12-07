"use client";

import Link from "next/link";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="screen flex flex-col items-center justify-center gap-4 text-center">
      <p className="text-2xl font-black">Something went wrong.</p>
      <p className="text-muted">The amp blew a fuse. Try again?</p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={reset}
          className="bg-accent-gradient text-accent-contrast min-h-12 rounded-2xl px-6 font-bold"
        >
          Try again
        </button>
        <Link
          href="/"
          className="bg-surface-2 flex min-h-12 items-center rounded-2xl px-6 font-bold"
        >
          Home
        </Link>
      </div>
    </main>
  );
}
