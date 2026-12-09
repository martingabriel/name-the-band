"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, createdGames } from "@/lib/client/api";
import { audio } from "@/lib/client/audio";
import { haptic } from "@/lib/client/haptics";
import { DIFFICULTY_SETTINGS, GENRE_LABELS } from "@/lib/game/config";
import { formatDuration } from "@/lib/game/format";
import type { GameView } from "@/lib/game/views";

function verdict(score: number, total: number): string {
  const ratio = score / total;
  if (ratio === 1) return "Flawless. Breakdown approved.";
  if (ratio >= 0.8) return "Certified scene kid.";
  if (ratio >= 0.5) return "Solid. Keep headbanging.";
  if (ratio >= 0.2) return "Warming up the pit.";
  return "Time for a playlist deep dive.";
}

export function ResultsScreen({ gameId }: { gameId: string }) {
  const router = useRouter();
  const [game, setGame] = useState<GameView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void api.game(gameId).then((response) => {
      if (cancelled) return;
      if (!response.ok) return setError(response.error.message);
      if (!response.data.finished) return router.replace(`/play/${gameId}`);
      setGame(response.data);
    });
    return () => {
      cancelled = true;
    };
  }, [gameId, router]);

  async function playAgain() {
    if (!game || starting) return;
    audio().unlock();
    haptic("tap");
    setStarting(true);
    const created = await api.createGame(game.genre, game.difficulty);
    if (!created.ok) {
      setStarting(false);
      setError(created.error.message);
      return;
    }
    createdGames.put(created.data);
    router.push(`/play/${created.data.game.id}`);
  }

  if (!game) {
    return (
      <main className="screen flex flex-col items-center justify-center gap-4 text-center">
        {error ? (
          <>
            <p className="text-lg font-semibold">{error}</p>
            <Link
              href="/"
              className="bg-accent-gradient text-accent-contrast flex min-h-12 items-center rounded-2xl px-6 font-bold"
            >
              Back to start
            </Link>
          </>
        ) : (
          <p className="text-muted">Loading results…</p>
        )}
      </main>
    );
  }

  return (
    <main className="screen mx-auto flex max-w-md flex-col gap-3 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:gap-x-12 lg:gap-y-6 lg:px-12 lg:py-10">
      <header className="shrink-0 text-center lg:col-start-1 lg:row-start-1 lg:self-end lg:text-left">
        <p className="text-gradient text-xs font-black tracking-[0.25em] uppercase lg:text-sm">
          Game over · {GENRE_LABELS[game.genre]} · {DIFFICULTY_SETTINGS[game.difficulty].label}
        </p>
        <h1
          className="text-5xl leading-tight font-black lg:my-2 lg:text-8xl"
          data-testid="final-score"
        >
          {game.score} / {game.totalRounds}
        </h1>
        <p className="text-muted text-sm lg:text-lg">
          Best streak{" "}
          <strong className="text-foreground" data-testid="best-streak">
            {game.bestStreak}
          </strong>
          {game.totalTimeMs !== null && (
            <>
              {" "}
              · Total time{" "}
              <strong className="text-foreground tabular-nums" data-testid="total-time">
                {formatDuration(game.totalTimeMs)}
              </strong>
            </>
          )}
        </p>
        <p className="text-muted text-sm lg:text-lg">{verdict(game.score, game.totalRounds)}</p>
      </header>

      <section
        aria-labelledby="review-heading"
        className="lg:glass flex min-h-0 flex-1 flex-col gap-1 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:gap-2 lg:rounded-3xl lg:p-5 lg:shadow-2xl"
      >
        <h2
          id="review-heading"
          className="lg:text-muted sr-only lg:not-sr-only lg:px-1 lg:text-sm lg:font-bold lg:tracking-wide lg:uppercase"
        >
          Round review
        </h2>
        <ol className="flex min-h-0 flex-1 flex-col gap-1" data-testid="review">
          {game.results.map((r) => {
            const yours = r.options[r.answerIndex];
            return (
              <li
                key={r.round}
                className="bg-surface flex min-h-0 flex-1 items-center gap-2.5 overflow-hidden rounded-lg px-2 lg:gap-4 lg:rounded-xl lg:px-3"
              >
                <span className="text-muted w-5 shrink-0 text-right text-xs tabular-nums">
                  {r.round}
                </span>
                {r.answer.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- small Deezer CDN cover, shown as served
                  <img
                    src={r.answer.coverUrl}
                    alt=""
                    width={32}
                    height={32}
                    loading="lazy"
                    className="size-8 shrink-0 rounded object-cover lg:size-10 lg:rounded-md"
                  />
                ) : (
                  <span className="bg-surface-2 size-8 shrink-0 rounded" />
                )}
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-sm lg:text-base">
                    <strong>{r.answer.bandName}</strong> – {r.answer.title}
                  </span>
                  {!r.correct && yours && (
                    <span className="text-muted block truncate text-xs lg:text-sm">
                      You: {yours.bandName} – {yours.title}
                    </span>
                  )}
                </span>
                {r.timeMs !== null && (
                  <span
                    className="text-muted shrink-0 text-xs tabular-nums lg:text-sm"
                    data-testid="round-time"
                  >
                    {formatDuration(r.timeMs)}
                  </span>
                )}
                <span
                  className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                    r.correct
                      ? "bg-success text-success-contrast"
                      : "bg-danger text-danger-contrast"
                  }`}
                  role="img"
                  aria-label={r.correct ? "Correct" : "Wrong"}
                >
                  <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden="true">
                    <path
                      d={r.correct ? "M5 12.5l4.5 4.5L19 7.5" : "M6.5 6.5l11 11M17.5 6.5l-11 11"}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      {error && (
        <p
          role="alert"
          className="text-danger shrink-0 text-center text-sm lg:col-start-1 lg:row-start-3 lg:self-start"
        >
          {error}
        </p>
      )}

      <div className="flex shrink-0 flex-col gap-2 lg:col-start-1 lg:row-start-2 lg:mt-4">
        <button
          type="button"
          onClick={playAgain}
          disabled={starting}
          className="bg-accent-gradient text-accent-contrast focus-visible:ring-ring h-12 rounded-2xl font-bold transition-transform focus-visible:ring-4 focus-visible:outline-none active:scale-[0.98] disabled:opacity-60 lg:h-14 lg:text-lg"
        >
          {starting ? "Starting…" : "Play again"}
        </button>
        <div className="grid grid-cols-2 gap-2">
          <Link
            href={`/scores?genre=${game.genre}&difficulty=${game.difficulty}`}
            className="glass flex h-11 items-center justify-center rounded-2xl font-bold lg:h-12"
          >
            Best scores
          </Link>
          <Link
            href="/"
            className="glass flex h-11 items-center justify-center rounded-2xl font-bold lg:h-12"
          >
            Home
          </Link>
        </div>
      </div>
    </main>
  );
}
