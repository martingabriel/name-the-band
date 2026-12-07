import Link from "next/link";

export default function NotFound() {
  return (
    <main className="screen flex flex-col items-center justify-center gap-4 text-center">
      <p className="text-6xl font-black">404</p>
      <p className="text-muted">This page dropped out of the setlist.</p>
      <Link
        href="/"
        className="bg-accent-gradient text-accent-contrast flex min-h-12 items-center rounded-2xl px-6 font-bold"
      >
        Back to start
      </Link>
    </main>
  );
}
