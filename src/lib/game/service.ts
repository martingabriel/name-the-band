import { randomUUID } from "node:crypto";
import { and, asc, avg, count, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { cacheBands, GENRE_BANDS, songPools } from "../bands";
import type { TrackSource } from "../deezer/client";
import { DeezerError } from "../deezer/http";
import type { AppDatabase, DbOrTx } from "../db/open";
import { games, rounds, type Game, type Round } from "../db/schema";
import { loadAllBandTracks } from "../tracks/cache";
import {
  DIFFICULTY_SETTINGS,
  PREVIEW_REFRESH_MARGIN_MS,
  TOTAL_ROUNDS,
  type Difficulty,
  type Genre,
} from "./config";
import { answerMix, remainingAnswers } from "./answer-mix";
import { generateQuestion, NotEnoughTracksError, pickClipOffsetMs, usedTitlesOf } from "./question";
import type { Rng } from "./random";
import type {
  AnswerView,
  ApiErrorCode,
  CreatedGameView,
  GameStatsView,
  GameView,
  OptionView,
  QuestionView,
  RoundResultView,
  ScoresView,
} from "./views";

export class GameError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "GameError";
  }
}

export interface GameDeps {
  db: AppDatabase;
  source: TrackSource;
  rng?: Rng;
  now?: () => number;
}

/** How many different answer tracks to try when Deezer has no preview for one. */
const MAX_PREVIEW_ATTEMPTS = 5;
const SCORES_LIMIT = 10;

// ---------------------------------------------------------------------------
// Views

const optionViews = (round: Round): OptionView[] =>
  round.options.map((o, index) => ({ index, bandName: o.bandName, title: o.title }));

function questionView(round: Round, game: Game): QuestionView {
  return {
    gameId: game.id,
    round: round.number,
    totalRounds: game.totalRounds,
    audioUrl: `/api/audio/${round.audioToken}`,
    clipOffsetMs: round.clipOffsetMs,
    clipMs: game.clipMs,
    options: optionViews(round),
  };
}

function resultView(round: Round): RoundResultView {
  if (round.answerIndex === null) throw new Error("resultView() of an unanswered round");
  const answer = round.options[round.correctIndex]!;
  return {
    round: round.number,
    correct: round.answerIndex === round.correctIndex,
    answerIndex: round.answerIndex,
    correctIndex: round.correctIndex,
    options: optionViews(round),
    timeMs: round.answerMs,
    answer: {
      bandName: answer.bandName,
      title: answer.title,
      albumTitle: answer.albumTitle,
      coverUrl: answer.coverUrl,
    },
  };
}

const statsView = (game: Game): GameStatsView => ({
  score: game.score,
  streak: game.streak,
  bestStreak: game.bestStreak,
  totalTimeMs: game.totalMs,
  finished: game.status === "finished",
});

function gameView(game: Game, gameRounds: Round[]): GameView {
  const answered = gameRounds.filter((r) => r.answerIndex !== null);
  return {
    id: game.id,
    genre: game.genre,
    difficulty: game.difficulty,
    clipMs: game.clipMs,
    maxReplays: game.maxReplays,
    totalRounds: game.totalRounds,
    createdAt: game.createdAt.toISOString(),
    finishedAt: game.finishedAt?.toISOString() ?? null,
    nextRound: game.status === "finished" ? null : answered.length + 1,
    results: answered.map(resultView),
    ...statsView(game),
  };
}

// ---------------------------------------------------------------------------
// Queries

/**
 * The player's game. With `lock` (inside a transaction) the row is locked until
 * the transaction ends, so concurrent requests for one game queue up.
 */
async function requireGame(
  db: DbOrTx,
  gameId: string,
  playerId: string,
  options: { lock?: boolean } = {},
): Promise<Game> {
  const query = db.select().from(games).where(eq(games.id, gameId)).limit(1);
  const [game] = await (options.lock ? query.for("update") : query);
  // Someone else's game is reported as missing, so IDs can't be probed.
  if (!game || game.playerId !== playerId) throw new GameError("not_found", "Game not found.");
  return game;
}

const roundsOf = (db: DbOrTx, gameId: string) =>
  db.select().from(rounds).where(eq(rounds.gameId, gameId)).orderBy(asc(rounds.number));

async function findRound(db: DbOrTx, gameId: string, number: number) {
  const [round] = await db
    .select()
    .from(rounds)
    .where(and(eq(rounds.gameId, gameId), eq(rounds.number, number)))
    .limit(1);
  return round;
}

// ---------------------------------------------------------------------------
// Round generation

/** Concurrent requests for the same new round share one generation. */
const generating = new Map<string, Promise<Round>>();

function generateRound(deps: GameDeps, game: Game, number: number): Promise<Round> {
  const key = `${game.id}:${number}`;
  let pending = generating.get(key);
  if (!pending) {
    pending = buildRound(deps, game, number).finally(() => generating.delete(key));
    generating.set(key, pending);
  }
  return pending;
}

async function buildRound(deps: GameDeps, game: Game, number: number): Promise<Round> {
  const { db, source } = deps;
  const rng = deps.rng ?? Math.random;
  const now = deps.now ?? Date.now;
  // The genre's bands with their songs, cut to their albums and song limits (see bands.ts).
  const bands = GENRE_BANDS[game.genre];
  const loaded = await loadAllBandTracks(db, source, cacheBands(game.genre));
  const tracksByBand = songPools(bands, loaded.tracksByBand);
  // Answers per game from big, mid-size and small bands (see answer-mix.ts).
  const mix = answerMix(
    bands.filter((b) => (tracksByBand.get(b.id)?.length ?? 0) > 0),
    loaded.fansByBand,
  );
  const previous = await roundsOf(db, game.id);
  const excluded = new Set<number>();

  for (let attempt = 1; attempt <= MAX_PREVIEW_ATTEMPTS; attempt++) {
    let question;
    try {
      question = generateQuestion({
        bands,
        tracksByBand,
        usedTitles: usedTitlesOf(previous),
        usedAnswerBandIds: new Set(previous.map((r) => r.bandId)),
        excludedAnswerTrackIds: excluded,
        songsPerBand: DIFFICULTY_SETTINGS[game.difficulty].songsPerBand,
        answerMix: {
          mix,
          remaining: remainingAnswers(
            mix,
            previous.map((r) => r.bandId),
          ),
        },
        rng,
      });
    } catch (error) {
      if (error instanceof NotEnoughTracksError) {
        throw new GameError("not_enough_tracks", "Couldn't load enough songs. Try again soon.");
      }
      throw error;
    }
    const answer = question.options[question.correctIndex]!;

    // A fresh signed URL per question: cached ones would have expired long ago.
    let preview;
    try {
      preview = await source.trackPreview(answer.trackId);
    } catch (error) {
      if (error instanceof DeezerError && !error.retryable) {
        excluded.add(answer.trackId);
        continue;
      }
      throw new GameError("source_unavailable", "Deezer is not responding. Try again soon.");
    }

    // If another server instance created this round first, its row wins and is returned.
    await db
      .insert(rounds)
      .values({
        gameId: game.id,
        number,
        audioToken: randomUUID(),
        trackId: answer.trackId,
        bandId: answer.bandId,
        options: question.options,
        correctIndex: question.correctIndex,
        clipOffsetMs: pickClipOffsetMs(game.clipMs, rng),
        previewUrl: preview.url,
        previewExpiresAt: preview.expiresAt,
        // Same clock as startedAt and answeredAt (see guessTimeMs).
        createdAt: new Date(now()),
      })
      .onConflictDoNothing();
    return (await findRound(db, game.id, number))!;
  }
  throw new GameError("source_unavailable", "Couldn't find a playable song. Try again.");
}

// ---------------------------------------------------------------------------
// Public API

export async function createGame(
  deps: GameDeps,
  input: { playerId: string; genre: Genre; difficulty: Difficulty },
): Promise<CreatedGameView> {
  const { db } = deps;
  const settings = DIFFICULTY_SETTINGS[input.difficulty];
  const [game] = await db
    .insert(games)
    .values({
      id: randomUUID(),
      playerId: input.playerId,
      genre: input.genre,
      difficulty: input.difficulty,
      clipMs: settings.clipMs,
      maxReplays: settings.maxReplays,
      totalRounds: TOTAL_ROUNDS,
      status: "active",
      totalMs: 0,
    })
    .returning();
  if (!game) throw new Error("Could not create the game");
  try {
    const first = await generateRound(deps, game, 1);
    return { game: gameView(game, [first]), question: questionView(first, game) };
  } catch (error) {
    await db.delete(games).where(eq(games.id, game.id));
    throw error;
  }
}

export async function getGame(
  db: AppDatabase,
  gameId: string,
  playerId: string,
): Promise<GameView> {
  const game = await requireGame(db, gameId, playerId);
  return gameView(game, await roundsOf(db, gameId));
}

/**
 * The question for round `number`: the current one, or the next one once the
 * current round is answered (so the client can preload its audio). Later rounds
 * don't exist yet.
 */
export async function getQuestion(
  deps: GameDeps,
  input: { gameId: string; playerId: string; number: number },
): Promise<QuestionView> {
  const game = await requireGame(deps.db, input.gameId, input.playerId);
  if (input.number < 1 || input.number > game.totalRounds) {
    throw new GameError("not_found", "This game has no such round.");
  }
  const existing = await findRound(deps.db, game.id, input.number);
  if (existing) return questionView(existing, game);
  if (game.status === "finished") throw new GameError("game_finished", "This game is over.");
  const answered = (await roundsOf(deps.db, game.id)).filter((r) => r.answerIndex !== null).length;
  if (input.number !== answered + 1) {
    throw new GameError("round_not_available", "Answer the current round first.");
  }
  return questionView(await generateRound(deps, game, input.number), game);
}

/**
 * Marks the moment a round's clip first started playing: the guess time runs
 * from here to the answer. Later calls (replays, a reload) keep the first time.
 * Both ends are timed on the server, so a client can't report a faster time;
 * network delay adds about the same small amount to every round.
 */
export async function startRound(
  db: AppDatabase,
  input: { gameId: string; playerId: string; round: number },
  now: () => number = Date.now,
): Promise<{ started: true }> {
  const game = await requireGame(db, input.gameId, input.playerId);
  const round = await findRound(db, game.id, input.round);
  if (!round) throw new GameError("round_not_available", "This round hasn't started.");
  if (round.startedAt === null && round.answerIndex === null) {
    await db
      .update(rounds)
      .set({ startedAt: new Date(now()) })
      .where(
        and(eq(rounds.gameId, game.id), eq(rounds.number, round.number), isNull(rounds.startedAt)),
      );
  }
  return { started: true };
}

/**
 * Guess time of a round answered at `answeredAt`: from the clip's first play,
 * or, if it never played (audio failed), from when the round was created, so
 * skipping the start report can only make a time longer.
 */
function guessTimeMs(round: Round, answeredAt: Date): number {
  const from = round.startedAt ?? round.createdAt;
  return Math.max(0, answeredAt.getTime() - from.getTime());
}

/**
 * Records an answer. Repeating the same request returns the stored result.
 * The game row is locked for the transaction, so two answers arriving together
 * (a double tap, or two server instances) are handled one after the other and
 * the second just gets the first one's result.
 */
export async function answerRound(
  db: AppDatabase,
  input: { gameId: string; playerId: string; round: number; optionIndex: number },
  now: () => number = Date.now,
): Promise<AnswerView> {
  return db.transaction(async (tx) => {
    const game = await requireGame(tx, input.gameId, input.playerId, { lock: true });
    const round = await findRound(tx, game.id, input.round);
    if (!round) throw new GameError("round_not_available", "This round hasn't started.");
    if (round.answerIndex !== null) return { result: resultView(round), ...statsView(game) };
    if (game.status === "finished") throw new GameError("game_finished", "This game is over.");
    if (input.optionIndex >= round.options.length) {
      throw new GameError("invalid_request", "No such option.");
    }

    const correct = input.optionIndex === round.correctIndex;
    const streak = correct ? game.streak + 1 : 0;
    const finished = round.number >= game.totalRounds;
    const answeredAt = new Date(now());
    const answerMs = guessTimeMs(round, answeredAt);
    const [updatedRound] = await tx
      .update(rounds)
      .set({ answerIndex: input.optionIndex, isCorrect: correct, answeredAt, answerMs })
      .where(and(eq(rounds.gameId, game.id), eq(rounds.number, round.number)))
      .returning();
    const [updatedGame] = await tx
      .update(games)
      .set({
        score: game.score + (correct ? 1 : 0),
        streak,
        bestStreak: Math.max(game.bestStreak, streak),
        // Games from before guess times were measured keep no total.
        totalMs: game.totalMs === null ? null : game.totalMs + answerMs,
        ...(finished ? { status: "finished" as const, finishedAt: answeredAt } : {}),
      })
      .where(eq(games.id, game.id))
      .returning();
    if (!updatedRound || !updatedGame) throw new Error("Could not save the answer");
    return { result: resultView(updatedRound), ...statsView(updatedGame) };
  });
}

/**
 * The signed preview URL behind an audio token, refreshed from Deezer when it
 * has (almost) expired. Only the game's player can use the token.
 */
export async function resolveAudio(
  deps: GameDeps,
  input: { token: string; playerId: string; forceRefresh?: boolean },
): Promise<string> {
  const { db, source } = deps;
  const now = deps.now ?? Date.now;
  const [round] = await db.select().from(rounds).where(eq(rounds.audioToken, input.token)).limit(1);
  if (!round) throw new GameError("not_found", "Audio not found.");
  await requireGame(db, round.gameId, input.playerId);
  const expiresSoon = round.previewExpiresAt.getTime() - now() < PREVIEW_REFRESH_MARGIN_MS;
  if (!expiresSoon && !input.forceRefresh) return round.previewUrl;
  try {
    const fresh = await source.trackPreview(round.trackId);
    await db
      .update(rounds)
      .set({ previewUrl: fresh.url, previewExpiresAt: fresh.expiresAt })
      .where(eq(rounds.audioToken, input.token));
    return fresh.url;
  } catch {
    throw new GameError("source_unavailable", "Couldn't load this song's audio.");
  }
}

export async function bestScores(
  db: AppDatabase,
  playerId: string,
  genre: Genre,
  difficulty: Difficulty,
): Promise<ScoresView> {
  const finished = and(
    eq(games.playerId, playerId),
    eq(games.genre, genre),
    eq(games.difficulty, difficulty),
    eq(games.status, "finished"),
    isNotNull(games.finishedAt),
  );
  const top = await db
    .select()
    .from(games)
    .where(finished)
    // Equal scores: the faster game first (games without a time last).
    .orderBy(desc(games.score), asc(games.totalMs), desc(games.bestStreak), asc(games.finishedAt))
    .limit(SCORES_LIMIT);
  const [totals] = await db
    .select({ played: count(), average: avg(games.score) })
    .from(games)
    .where(finished);
  return {
    genre,
    difficulty,
    entries: top.map((g) => ({
      gameId: g.id,
      genre: g.genre,
      difficulty: g.difficulty,
      score: g.score,
      totalRounds: g.totalRounds,
      bestStreak: g.bestStreak,
      totalTimeMs: g.totalMs,
      finishedAt: g.finishedAt!.toISOString(),
    })),
    gamesPlayed: totals?.played ?? 0,
    averageScore: totals?.average == null ? null : Number(totals.average),
  };
}
