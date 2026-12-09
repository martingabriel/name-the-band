import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { DEFAULT_GENRE, DIFFICULTIES, GENRES } from "../game/config";
import type { CachedTrack } from "../tracks/types";

const timestampTz = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => timestampTz("created_at").notNull().defaultNow();
/** Deezer IDs: tracks go past 2^31 (4.3 billion seen), so plain integers would overflow. */
const deezerId = (name: string) => bigint(name, { mode: "number" });

/**
 * Each band's top tracks from Deezer (/artist/{id}/top) plus the tracks of its
 * chosen albums, filtered to tracks where the band is the main artist.
 * Refreshed when older than 24 h. Holds no audio and no preview URLs (those
 * are signed and expire).
 */
export const bandTracks = pgTable("band_tracks", {
  /** Deezer artist ID from the seed list. */
  bandId: deezerId("band_id").primaryKey(),
  tracks: jsonb("tracks").$type<CachedTrack[]>().notNull(),
  fetchedAt: timestampTz("fetched_at").notNull(),
  /** What was fetched: "top", or "top+<album IDs>" (see sourceKey() in tracks/cache.ts). */
  source: text("source").notNull().default(""),
  /** The band's Deezer fans when fetched; famous bands are likelier answers. Null in old rows. */
  fans: integer("fans"),
});

export const games = pgTable(
  "games",
  {
    id: text("id").primaryKey(),
    /** Anonymous player UUID kept in the browser's localStorage. */
    playerId: text("player_id").notNull(),
    genre: text("genre", { enum: GENRES }).notNull().default(DEFAULT_GENRE),
    difficulty: text("difficulty", { enum: DIFFICULTIES }).notNull(),
    /** Snapshot of the difficulty settings when the game was created. */
    clipMs: integer("clip_ms").notNull(),
    maxReplays: integer("max_replays").notNull(),
    totalRounds: integer("total_rounds").notNull(),
    status: text("status", { enum: ["active", "finished"] }).notNull(),
    score: integer("score").notNull().default(0),
    streak: integer("streak").notNull().default(0),
    bestStreak: integer("best_streak").notNull().default(0),
    /**
     * Sum of the answered rounds' guess times (see rounds.answer_ms). Null for
     * games from before guess times were measured.
     */
    totalMs: integer("total_ms"),
    createdAt: createdAt(),
    finishedAt: timestampTz("finished_at"),
  },
  (t) => [
    index("games_player_scores_idx").on(t.playerId, t.status, t.genre, t.difficulty, t.score),
  ],
);

/** One option of a round, as stored on the server. */
export interface RoundOption {
  trackId: number;
  bandId: number;
  bandName: string;
  title: string;
  albumTitle: string;
  coverUrl: string | null;
  rank: number;
}

/**
 * One question. Everything here stays on the server until the round is
 * answered; the client only ever sees the option labels and `audioToken`.
 */
export const rounds = pgTable(
  "rounds",
  {
    gameId: text("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    /** 1-based round number. */
    number: integer("number").notNull(),
    /** Opaque, random ID the client uses to fetch the audio (/api/audio/{token}). */
    audioToken: text("audio_token").notNull(),
    trackId: deezerId("track_id").notNull(),
    bandId: deezerId("band_id").notNull(),
    options: jsonb("options").$type<RoundOption[]>().notNull(),
    correctIndex: integer("correct_index").notNull(),
    clipOffsetMs: integer("clip_offset_ms").notNull(),
    /** Signed Deezer preview URL, fetched fresh when the question was generated. */
    previewUrl: text("preview_url").notNull(),
    previewExpiresAt: timestampTz("preview_expires_at").notNull(),
    answerIndex: integer("answer_index"),
    isCorrect: boolean("is_correct"),
    /** When the clip first started playing (reported by the client, timed by the server). */
    startedAt: timestampTz("started_at"),
    answeredAt: timestampTz("answered_at"),
    /**
     * Guess time: answered_at − started_at, measured on the server. Without a
     * start (the audio never played) it counts from when the round was created.
     */
    answerMs: integer("answer_ms"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.number] }),
    uniqueIndex("rounds_audio_token_idx").on(t.audioToken),
  ],
);

export type Game = typeof games.$inferSelect;
export type Round = typeof rounds.$inferSelect;
