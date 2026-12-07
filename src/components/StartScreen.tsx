"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, createdGames } from "@/lib/client/api";
import { audio } from "@/lib/client/audio";
import { haptic } from "@/lib/client/haptics";
import {
  DIFFICULTIES,
  DIFFICULTY_SETTINGS,
  TOTAL_ROUNDS,
  type Difficulty,
} from "@/lib/game/config";

const BLURB: Record<Difficulty, string> = {
  easy: "3 s clip · 3 replays",
  medium: "2 s clip · 2 replays",
  hard: "1 s clip · 1 replay",
};

export function StartScreen() {
  const router = useRouter();
  const [pending, setPending] = useState<Difficulty | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function start(difficulty: Difficulty) {
    if (pending) return;
    // This tap unlocks audio for the whole game (iOS needs it inside the tap).
    audio().unlock();
    haptic("tap");
    setPending(difficulty);
    setError(null);
    const created = await api.createGame(difficulty);
    if (!created.ok) {
      setPending(null);
      setError(created.error.message);
      return;
    }
    createdGames.put(created.data);
    router.push(`/play/${created.data.game.id}`);
  }

  return (
    <main className="screen mx-auto flex max-w-md flex-col">
      <div className="flex min-h-0 flex-1 flex-col justify-center gap-2 text-center">
        <p className="text-accent text-xs font-bold tracking-[0.3em] uppercase">
          Metalcore edition
        </p>
        <h1 className="text-5xl leading-none font-black tracking-tight [@media(max-height:620px)]:text-4xl">
          Name That Band
        </h1>
        <p className="text-muted mx-auto mt-2 max-w-72">
          Hear a split second of a song. Pick the band and the song. {TOTAL_ROUNDS} rounds.
        </p>
      </div>

      <section aria-labelledby="difficulty-heading" className="flex shrink-0 flex-col gap-3">
        <h2
          id="difficulty-heading"
          className="text-muted text-sm font-bold tracking-wide uppercase"
        >
          Choose difficulty
        </h2>
        {DIFFICULTIES.map((difficulty) => (
          <button
            key={difficulty}
            type="button"
            onClick={() => start(difficulty)}
            disabled={pending !== null}
            aria-label={`Play ${DIFFICULTY_SETTINGS[difficulty].label}: ${BLURB[difficulty]}`}
            className={[
              "flex min-h-16 items-center justify-between gap-3 rounded-2xl border-2 px-5 text-left",
              "transition-transform active:scale-[0.98] disabled:opacity-60",
              "focus-visible:ring-ring focus-visible:ring-4 focus-visible:outline-none",
              difficulty === "medium"
                ? "border-accent bg-accent text-accent-contrast"
                : "border-surface-2 bg-surface",
            ].join(" ")}
          >
            <span>
              <span className="block text-xl font-black">
                {DIFFICULTY_SETTINGS[difficulty].label}
              </span>
              <span className="block text-sm opacity-80">{BLURB[difficulty]}</span>
            </span>
            {pending === difficulty ? (
              <span className="size-6 animate-spin rounded-full border-[3px] border-current border-t-transparent" />
            ) : (
              <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
                <path d="M8 5v14l11-7z" fill="currentColor" />
              </svg>
            )}
          </button>
        ))}
        {error && (
          <p role="alert" className="text-danger text-center text-sm">
            {error}
          </p>
        )}
        <Link
          href="/scores"
          className="text-muted hover:text-foreground flex min-h-12 items-center justify-center rounded-2xl font-bold"
        >
          Best scores
        </Link>
      </section>
    </main>
  );
}
