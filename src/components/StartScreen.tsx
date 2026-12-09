"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, createdGames } from "@/lib/client/api";
import { audio } from "@/lib/client/audio";
import { setGenre, useGenre } from "@/lib/client/genre";
import { haptic } from "@/lib/client/haptics";
import {
  DIFFICULTIES,
  DIFFICULTY_SETTINGS,
  GENRE_LABELS,
  GENRES,
  TOTAL_ROUNDS,
  type Difficulty,
} from "@/lib/game/config";
import { Equalizer } from "./Equalizer";

const BLURB: Record<Difficulty, string> = {
  easy: "3 s clip · 3 replays · biggest hits",
  medium: "2 s clip · 2 replays · popular songs",
  hard: "1 s clip · 1 replay · popular songs",
};

const STEPS = [
  ["Listen", "A split second of a song plays."],
  ["Guess", "Pick the band and the song from five options."],
  ["Hear the rest", "The song carries on where your clip stopped."],
] as const;

export function StartScreen() {
  const router = useRouter();
  const genre = useGenre();
  const [pending, setPending] = useState<Difficulty | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function start(difficulty: Difficulty) {
    if (pending) return;
    // This tap unlocks audio for the whole game (iOS needs it inside the tap).
    audio().unlock();
    haptic("tap");
    setPending(difficulty);
    setError(null);
    const created = await api.createGame(genre, difficulty);
    if (!created.ok) {
      setPending(null);
      setError(created.error.message);
      return;
    }
    createdGames.put(created.data);
    router.push(`/play/${created.data.game.id}`);
  }

  return (
    <main className="screen mx-auto flex max-w-md flex-col lg:max-w-6xl lg:flex-row lg:items-center lg:gap-20 lg:px-16">
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-center lg:items-start lg:gap-5 lg:text-left">
        <Equalizer className="short:hidden mb-2 lg:mb-0 lg:h-14" />
        <p className="text-gradient text-xs font-black tracking-[0.3em] uppercase lg:text-sm">
          {GENRE_LABELS[genre]} edition
        </p>
        <h1 className="short:text-4xl text-5xl leading-none font-black tracking-tight lg:text-8xl">
          Name That Band
        </h1>
        <p className="text-muted mx-auto mt-2 max-w-72 lg:mx-0 lg:max-w-lg lg:text-xl">
          Hear a split second of a song. Pick the band and the song. {TOTAL_ROUNDS} rounds.
        </p>
        <ol className="mt-4 hidden gap-3 lg:grid lg:grid-cols-3">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="glass rounded-2xl p-4">
              <span className="text-gradient text-2xl font-black">{i + 1}</span>
              <p className="mt-1 font-bold">{title}</p>
              <p className="text-muted text-sm">{text}</p>
            </li>
          ))}
        </ol>
      </div>

      <section
        aria-labelledby="difficulty-heading"
        className="lg:glass flex shrink-0 flex-col gap-3 lg:w-[26rem] lg:rounded-3xl lg:p-7 lg:shadow-2xl"
      >
        <h2 id="genre-heading" className="text-muted text-sm font-bold tracking-wide uppercase">
          Choose genre
        </h2>
        <div
          role="radiogroup"
          aria-labelledby="genre-heading"
          className="glass grid shrink-0 grid-cols-4 gap-1 rounded-2xl p-1"
        >
          {GENRES.map((g) => (
            <button
              key={g}
              type="button"
              role="radio"
              aria-checked={g === genre}
              disabled={pending !== null}
              onClick={() => {
                haptic("tap");
                setGenre(g);
              }}
              className={`focus-visible:ring-ring h-11 rounded-xl px-1 text-sm font-bold transition-colors focus-visible:ring-4 focus-visible:outline-none sm:text-base ${
                g === genre
                  ? "bg-accent-gradient text-accent-contrast"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {GENRE_LABELS[g]}
            </button>
          ))}
        </div>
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
            aria-label={`Play ${GENRE_LABELS[genre]} on ${DIFFICULTY_SETTINGS[difficulty].label}: ${BLURB[difficulty]}`}
            className={[
              "flex min-h-16 items-center justify-between gap-3 rounded-2xl border px-5 text-left",
              "transition-transform active:scale-[0.98] disabled:opacity-60 lg:min-h-20",
              "hover:-translate-y-0.5 hover:shadow-lg",
              "focus-visible:ring-ring focus-visible:ring-4 focus-visible:outline-none",
              difficulty === "medium"
                ? "bg-accent-gradient text-accent-contrast border-transparent shadow-lg"
                : "glass",
            ].join(" ")}
          >
            <span>
              <span className="block text-xl font-black lg:text-2xl">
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
          href={`/scores?genre=${genre}`}
          // Starting a game would cancel the prefetch, which WebKit reports as an error.
          prefetch={false}
          className="text-muted hover:text-foreground flex min-h-12 items-center justify-center rounded-2xl font-bold"
        >
          Best scores
        </Link>
        <p className="text-muted hidden text-center text-xs lg:block">
          On a keyboard: <span className="kbd">1</span>–<span className="kbd">5</span> answer,{" "}
          <span className="kbd">Space</span> replay, <span className="kbd">Enter</span> next round.
        </p>
      </section>
    </main>
  );
}
