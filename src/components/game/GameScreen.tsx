"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { api, createdGames } from "@/lib/client/api";
import { audio, type LoadedAudio, type Playback } from "@/lib/client/audio";
import { haptic } from "@/lib/client/haptics";
import {
  DIFFICULTY_SETTINGS,
  GENRE_LABELS,
  REVEAL_MS,
  type Difficulty,
  type Genre,
} from "@/lib/game/config";
import type { GameStatsView, QuestionView, RoundResultView } from "@/lib/game/views";
import { OptionButton, type OptionState } from "./OptionButton";
import { PlayButton } from "./PlayButton";
import { RevealCard, type RevealProgress } from "./RevealCard";

interface GameMeta {
  genre: Genre;
  difficulty: Difficulty;
  maxReplays: number;
  totalRounds: number;
}

type AudioStatus = "loading" | "ready" | "error";

interface RoundState {
  question: QuestionView;
  audio: AudioStatus;
  /** Times the clip has been played: the automatic first play plus replays. */
  plays: number;
  playing: boolean;
  /** Option the player tapped (set immediately, before the server answers). */
  chosen: number | null;
  result: RoundResultView | null;
}

const newRound = (question: QuestionView): RoundState => ({
  question,
  audio: "loading",
  plays: 0,
  playing: false,
  chosen: null,
  result: null,
});

const EMPTY_STATS: GameStatsView = {
  score: 0,
  streak: 0,
  bestStreak: 0,
  totalTimeMs: 0,
  finished: false,
};

/** Answers open once the clip has been heard (or its audio failed to load). */
const canAnswerRound = (round: RoundState) =>
  round.chosen === null && !round.result && (round.plays > 0 || round.audio === "error");

export function GameScreen({ gameId }: { gameId: string }) {
  const router = useRouter();
  // A game just created on the start screen arrives with its first question.
  const [handoff] = useState(() => createdGames.get(gameId) ?? null);
  const [meta, setMeta] = useState<GameMeta | null>(handoff?.game ?? null);
  const [stats, setStats] = useState<GameStatsView>(handoff?.game ?? EMPTY_STATS);
  const [round, setRound] = useState<RoundState | null>(() =>
    handoff ? newRound(handoff.question) : null,
  );
  const [needsTap, setNeedsTap] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [advancing, setAdvancing] = useState(false);
  /** Right (true) or wrong (false) for every answered round, in order. */
  const [history, setHistory] = useState<boolean[]>([]);
  /** Timing of the song part playing after an answer, for the cover's progress bar. */
  const [revealProgress, setRevealProgress] = useState<({ round: number } & RevealProgress) | null>(
    null,
  );

  const playbackRef = useRef<Playback | null>(null);
  // Set synchronously, so a fast double tap can't act twice before React re-renders.
  const busyRef = useRef({ playing: false, answeredRound: 0, advancing: false });
  const autoPlayedRef = useRef<string | null>(null);
  const nextQuestionRef = useRef<Promise<QuestionView | null> | null>(null);
  /** The "clip started" report of each round (the server times the guess from it). */
  const startReportsRef = useRef(new Map<number, Promise<unknown>>());

  // --- Otherwise (reload, shared link) load the game and its current round.
  useEffect(() => {
    if (handoff) return;
    let cancelled = false;
    void (async () => {
      const game = await api.game(gameId);
      if (cancelled) return;
      if (!game.ok) return setError(game.error.message);
      if (game.data.finished || game.data.nextRound === null) {
        router.replace(`/results/${gameId}`);
        return;
      }
      setMeta(game.data);
      setStats(game.data);
      setHistory(game.data.results.map((r) => r.correct));
      const question = await api.question(gameId, game.data.nextRound);
      if (cancelled) return;
      if (!question.ok) return setError(question.error.message);
      setRound(newRound(question.data));
    })();
    return () => {
      cancelled = true;
    };
  }, [gameId, handoff, router]);

  // Stop any sound when leaving the screen, and let the audio output sleep.
  useEffect(
    () => () => {
      audio().stop();
      audio().sleep();
    },
    [],
  );

  const audioUrl = round?.question.audioUrl;

  // --- Preload and decode the round's audio before it can be played.
  useEffect(() => {
    if (!audioUrl) return;
    let cancelled = false;
    audio()
      .load(audioUrl)
      .then(
        () =>
          !cancelled &&
          setRound((r) => (r && r.question.audioUrl === audioUrl ? { ...r, audio: "ready" } : r)),
        () =>
          !cancelled &&
          setRound((r) => (r && r.question.audioUrl === audioUrl ? { ...r, audio: "error" } : r)),
      );
    return () => {
      cancelled = true;
    };
  }, [audioUrl]);

  const playClip = useCallback(
    async (question: QuestionView) => {
      if (busyRef.current.playing) return;
      busyRef.current.playing = true;
      let loaded: LoadedAudio;
      try {
        loaded = await audio().load(question.audioUrl);
      } catch {
        busyRef.current.playing = false;
        return;
      }
      playbackRef.current?.stop();
      const playback = audio().play(
        "clip",
        question.audioUrl,
        loaded,
        question.clipOffsetMs,
        question.clipMs,
      );
      playbackRef.current = playback;
      // First play of this round (in this page): the guess time starts now.
      if (!startReportsRef.current.has(question.round)) {
        startReportsRef.current.set(question.round, api.startRound(gameId, question.round));
      }
      setRound((r) =>
        r && r.question === question ? { ...r, plays: r.plays + 1, playing: true } : r,
      );
      await playback.ended;
      busyRef.current.playing = false;
      setRound((r) => (r && r.question === question ? { ...r, playing: false } : r));
    },
    [gameId],
  );

  // --- Auto-play once per round, as soon as the audio is ready.
  useEffect(() => {
    if (!round || round.audio !== "ready" || round.plays > 0 || round.result) return;
    if (autoPlayedRef.current === round.question.audioUrl) return;
    autoPlayedRef.current = round.question.audioUrl;
    const question = round.question;
    void audio()
      .canPlayWithoutTap()
      .then((ok) => {
        if (ok) void playClip(question);
        else setNeedsTap(true);
      });
  }, [round, playClip]);

  const maxPlays = 1 + (meta?.maxReplays ?? 0);

  function onPlay() {
    if (!round || round.audio !== "ready" || round.playing || round.result) return;
    if (busyRef.current.playing) return;
    audio().unlock();
    setNeedsTap(false);
    if (round.plays >= maxPlays) return;
    haptic("tap");
    void playClip(round.question);
  }

  function playReveal(question: QuestionView) {
    void audio()
      .load(question.audioUrl)
      .then((loaded) => {
        // The song carries on from where the clip ended; if the clip is still
        // playing, without a gap (the server leaves room for 10 s after the clip).
        const start = question.clipOffsetMs + question.clipMs;
        const playback = audio().play("reveal", question.audioUrl, loaded, start, REVEAL_MS, {
          after: playbackRef.current,
        });
        playbackRef.current = playback;
        // The cover's progress bar runs exactly while this part plays.
        setRevealProgress({
          round: question.round,
          delayMs: playback.startsInMs,
          durationMs: playback.durationMs,
        });
      })
      .catch(() => undefined);
  }

  async function onAnswer(index: number) {
    if (!round || round.chosen !== null || round.result) return;
    const { question } = round;
    if (busyRef.current.answeredRound === question.round) return;
    busyRef.current.answeredRound = question.round;
    setError(null);
    // The clip keeps playing: the reveal will carry on from where it ends.
    audio().unlock();
    haptic("tap");
    setRound({ ...round, chosen: index });
    // The start must be recorded before the answer, or the time would count from
    // the round's creation.
    await startReportsRef.current.get(question.round);
    const response = await api.answer(gameId, question.round, index);
    if (!response.ok) {
      setError(response.error.message);
      busyRef.current.answeredRound = 0;
      setRound((r) => (r && r.question === question ? { ...r, chosen: null } : r));
      return;
    }
    const { result, ...nextStats } = response.data;
    setRound((r) => (r && r.question === question ? { ...r, result } : r));
    setStats(nextStats);
    setHistory((h) => {
      const next = [...h];
      next[question.round - 1] = result.correct;
      return next;
    });
    haptic(result.correct ? "success" : "error");
    playReveal(question);
    // Fetch the next question and decode its audio while the reveal plays.
    if (!nextStats.finished) {
      nextQuestionRef.current = api.question(gameId, question.round + 1).then((next) => {
        if (!next.ok) return null;
        void audio()
          .load(next.data.audioUrl)
          .catch(() => undefined);
        return next.data;
      });
    }
  }

  async function onNext() {
    if (!round?.result || advancing || busyRef.current.advancing) return;
    busyRef.current.advancing = true;
    setError(null);
    audio().unlock();
    audio().stop();
    haptic("tap");
    if (stats.finished) {
      router.push(`/results/${gameId}`);
      return;
    }
    setAdvancing(true);
    const next = await (nextQuestionRef.current ??
      api.question(gameId, round.question.round + 1).then((r) => (r.ok ? r.data : null)));
    nextQuestionRef.current = null;
    busyRef.current.advancing = false;
    setAdvancing(false);
    if (!next) {
      setError("Couldn't load the next round. Check your connection and try again.");
      return;
    }
    audio().release([next.audioUrl]);
    setRound(newRound(next));
  }

  // --- Keyboard (desktop): 1–5 answer, Space plays/replays, Enter goes on.
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!round || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    const digit = Number(event.key);
    if (Number.isInteger(digit) && digit >= 1 && digit <= round.question.options.length) {
      if (canAnswerRound(round)) {
        event.preventDefault();
        void onAnswer(digit - 1);
      }
      return;
    }
    // A focused button or link already handles Space and Enter itself.
    if (event.target instanceof Element && event.target.closest("button, a")) return;
    if (event.key === " " && !round.result) {
      event.preventDefault();
      onPlay();
    } else if (event.key === "Enter" && round.result) {
      event.preventDefault();
      void onNext();
    }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  if (error && !round) {
    return (
      <main className="screen flex flex-col items-center justify-center gap-4 text-center">
        <p className="text-lg font-semibold">{error}</p>
        <Link
          href="/"
          className="bg-accent-gradient text-accent-contrast flex min-h-12 items-center rounded-2xl px-6 font-bold"
        >
          Back to start
        </Link>
      </main>
    );
  }

  if (!round || !meta) {
    return (
      <main className="screen flex items-center justify-center" aria-busy="true">
        <p className="text-muted">Loading round…</p>
      </main>
    );
  }

  const { question, result } = round;
  const canAnswer = canAnswerRound(round);
  const optionState = (index: number): OptionState => {
    if (result) {
      if (index === result.correctIndex) return "correct";
      if (index === result.answerIndex) return "wrong";
      return "dimmed";
    }
    return round.chosen === index ? "pending" : "idle";
  };

  return (
    <main className="screen mx-auto flex max-w-md flex-col gap-3 lg:grid lg:max-w-6xl lg:grid-cols-2 lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-x-10 lg:gap-y-6 lg:px-12 lg:py-8">
      <header className="flex shrink-0 flex-col gap-2 lg:col-span-2">
        <div className="flex h-11 items-center justify-between gap-2">
          <Link
            href="/"
            aria-label="Quit game"
            className="text-muted hover:text-foreground -ml-2 flex size-11 items-center justify-center rounded-full"
          >
            <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
              <path
                d="M6 6l12 12M18 6L6 18"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
          </Link>
          <p
            className="text-sm font-bold tracking-wide uppercase lg:text-base"
            data-testid="round-counter"
          >
            Round {question.round} / {question.totalRounds}
          </p>
          <p className="text-right text-sm leading-tight lg:text-base">
            <span className="block font-bold" data-testid="score">
              Score {stats.score}
            </span>
            <span className="text-muted block">Streak {stats.streak}</span>
          </p>
        </div>
        <RoundProgress history={history} current={question.round} total={question.totalRounds} />
      </header>

      <section className="lg:glass flex min-h-0 flex-1 flex-col items-center justify-center gap-3 lg:h-full lg:max-h-[36rem] lg:self-center lg:rounded-3xl lg:p-8 lg:shadow-2xl">
        {result ? (
          <RevealCard
            key={question.round}
            result={result}
            progress={revealProgress?.round === question.round ? revealProgress : null}
            isLast={stats.finished}
            advancing={advancing}
            onNext={onNext}
          />
        ) : (
          <PlayButton
            key={question.round}
            status={round.audio}
            playing={round.playing}
            plays={round.plays}
            maxPlays={maxPlays}
            clipMs={question.clipMs}
            needsTap={needsTap}
            label={`${GENRE_LABELS[meta.genre]} · ${DIFFICULTY_SETTINGS[meta.difficulty].label}`}
            onPlay={onPlay}
            onRetry={() => {
              autoPlayedRef.current = null;
              setRound({ ...round, audio: "loading" });
              void audio()
                .load(question.audioUrl)
                .then(
                  () =>
                    setRound((r) => (r && r.question === question ? { ...r, audio: "ready" } : r)),
                  () =>
                    setRound((r) => (r && r.question === question ? { ...r, audio: "error" } : r)),
                );
            }}
          />
        )}
      </section>

      <div className="flex shrink-0 flex-col gap-2 lg:min-h-0 lg:justify-center lg:gap-3 lg:self-center">
        {error && (
          <p role="alert" className="text-danger shrink-0 text-center text-sm">
            {error}
          </p>
        )}
        <p className="text-muted hidden text-sm font-bold tracking-wide uppercase lg:block">
          Which band and song is it?
        </p>
        <ul className="flex shrink-0 flex-col gap-2 lg:gap-3" aria-label="Answers">
          {question.options.map((option) => (
            <li key={option.index}>
              <OptionButton
                bandName={option.bandName}
                title={option.title}
                shortcut={option.index + 1}
                state={optionState(option.index)}
                disabled={!canAnswer}
                onSelect={() => onAnswer(option.index)}
              />
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}

/** Ten segments: right, wrong, the current round, and rounds still to come. */
function RoundProgress({
  history,
  current,
  total,
}: {
  history: readonly boolean[];
  current: number;
  total: number;
}) {
  return (
    <div className="short:hidden flex gap-1" aria-hidden="true" data-testid="round-progress">
      {Array.from({ length: total }, (_, i) => {
        const done = history[i];
        const color =
          done === true
            ? "bg-success"
            : done === false
              ? "bg-danger"
              : i + 1 === current
                ? "bg-accent-gradient"
                : "bg-surface-2";
        return <span key={i} className={`h-1.5 flex-1 rounded-full ${color}`} />;
      })}
    </div>
  );
}
