"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { useGenre } from "@/lib/client/genre";
import {
  DIFFICULTIES,
  DIFFICULTY_SETTINGS,
  GENRE_LABELS,
  GENRES,
  type Difficulty,
  type Genre,
} from "@/lib/game/config";
import { formatDuration } from "@/lib/game/format";
import type { ScoresView } from "@/lib/game/views";

const dateFormat = new Intl.DateTimeFormat("en", { day: "numeric", month: "short" });

const tabClass = (selected: boolean) =>
  `focus-visible:ring-ring h-11 rounded-xl px-1 text-sm font-bold transition-colors focus-visible:ring-4 focus-visible:outline-none sm:text-base ${
    selected ? "bg-accent-gradient text-accent-contrast" : "text-muted hover:text-foreground"
  }`;

export function ScoresScreen({
  initialGenre,
  initialDifficulty,
}: {
  /** From the URL; null shows the genre the player picked last. */
  initialGenre: Genre | null;
  initialDifficulty: Difficulty;
}) {
  const storedGenre = useGenre();
  const [pickedGenre, setPickedGenre] = useState<Genre | null>(initialGenre);
  const genre = pickedGenre ?? storedGenre;
  const [difficulty, setDifficulty] = useState<Difficulty>(initialDifficulty);
  const [scores, setScores] = useState<ScoresView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api.scores(genre, difficulty).then((response) => {
      if (cancelled) return;
      if (response.ok) {
        setScores(response.data);
        setError(null);
      } else setError(response.error.message);
    });
    return () => {
      cancelled = true;
    };
  }, [genre, difficulty]);

  const current = scores?.genre === genre && scores.difficulty === difficulty ? scores : null;

  return (
    <main className="screen mx-auto flex max-w-md flex-col gap-3 lg:max-w-3xl lg:gap-5 lg:py-10">
      <header className="flex h-11 shrink-0 items-center gap-2">
        <Link
          href="/"
          aria-label="Back to start"
          className="text-muted hover:text-foreground -ml-2 flex size-11 items-center justify-center rounded-full"
        >
          <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
            <path
              d="M15 5l-7 7 7 7"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </Link>
        <h1 className="text-2xl font-black lg:text-4xl">Best scores</h1>
      </header>

      <div
        role="tablist"
        aria-label="Genre"
        className="glass grid shrink-0 grid-cols-4 gap-1 rounded-2xl p-1"
      >
        {GENRES.map((g) => (
          <button
            key={g}
            type="button"
            role="tab"
            aria-selected={g === genre}
            onClick={() => setPickedGenre(g)}
            className={tabClass(g === genre)}
          >
            {GENRE_LABELS[g]}
          </button>
        ))}
      </div>

      <div
        role="tablist"
        aria-label="Difficulty"
        className="glass grid shrink-0 grid-cols-3 gap-1 rounded-2xl p-1"
      >
        {DIFFICULTIES.map((d) => (
          <button
            key={d}
            type="button"
            role="tab"
            aria-selected={d === difficulty}
            onClick={() => setDifficulty(d)}
            className={tabClass(d === difficulty)}
          >
            {DIFFICULTY_SETTINGS[d].label}
          </button>
        ))}
      </div>

      <p className="text-muted shrink-0 text-sm" aria-live="polite">
        {current
          ? current.gamesPlayed === 0
            ? "No finished games yet."
            : `${current.gamesPlayed} ${current.gamesPlayed === 1 ? "game" : "games"} played · average ${current.averageScore?.toFixed(1)} / 10`
          : (error ?? "Loading…")}
      </p>

      <ol
        className="lg:glass flex min-h-0 flex-1 flex-col gap-1 lg:gap-2 lg:rounded-3xl lg:p-5 lg:shadow-2xl"
        data-testid="scores"
      >
        {current?.entries.map((entry, i) => (
          <li
            key={entry.gameId}
            className="bg-surface flex max-h-14 min-h-0 flex-1 items-center gap-3 rounded-xl px-3 lg:px-5"
          >
            <span
              className={`w-6 text-right font-black tabular-nums ${i === 0 ? "text-gradient" : "text-muted"}`}
            >
              {i + 1}
            </span>
            <span className="min-w-0 flex-1 text-xl font-black tabular-nums">
              {entry.score} / {entry.totalRounds}
              {entry.totalTimeMs !== null && (
                <span className="text-muted ml-2 text-sm font-bold" data-testid="score-time">
                  {formatDuration(entry.totalTimeMs)}
                </span>
              )}
            </span>
            <span className="text-muted text-right text-xs leading-tight">
              <span className="block">Best streak {entry.bestStreak}</span>
              <span className="block">{dateFormat.format(new Date(entry.finishedAt))}</span>
            </span>
          </li>
        ))}
        {current && current.entries.length === 0 && (
          <li className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
            <p className="text-muted">
              Finish a {GENRE_LABELS[genre].toLowerCase()} game on{" "}
              {DIFFICULTY_SETTINGS[difficulty].label.toLowerCase()} to get on the board.
            </p>
            <Link
              href="/"
              className="bg-accent-gradient text-accent-contrast flex min-h-12 items-center rounded-2xl px-6 font-bold"
            >
              Play now
            </Link>
          </li>
        )}
      </ol>
    </main>
  );
}
