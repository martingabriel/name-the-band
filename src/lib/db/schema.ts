import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { CachedTrack } from "../tracks/types";

const timestamp = (name: string) => integer(name, { mode: "timestamp_ms" });
const createdAt = () =>
  timestamp("created_at")
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`);

/**
 * Each band's top tracks from Deezer (/artist/{id}/top), filtered to tracks
 * where the band is the main artist. Refreshed when older than 24 h. Holds no
 * audio and no preview URLs (those are signed and expire).
 */
export const bandTracks = sqliteTable("band_tracks", {
  /** Deezer artist ID from the seed list. */
  bandId: integer("band_id").primaryKey(),
  tracks: text("tracks", { mode: "json" }).$type<CachedTrack[]>().notNull(),
  fetchedAt: timestamp("fetched_at").notNull(),
});

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const games = sqliteTable(
  "games",
  {
    id: text("id").primaryKey(),
    /** Anonymous player UUID kept in the browser's localStorage. */
    playerId: text("player_id").notNull(),
    difficulty: text("difficulty", { enum: DIFFICULTIES }).notNull(),
    /** Snapshot of the difficulty settings when the game was created. */
    clipMs: integer("clip_ms").notNull(),
    maxReplays: integer("max_replays").notNull(),
    totalRounds: integer("total_rounds").notNull(),
    status: text("status", { enum: ["active", "finished"] }).notNull(),
    score: integer("score").notNull().default(0),
    streak: integer("streak").notNull().default(0),
    bestStreak: integer("best_streak").notNull().default(0),
    createdAt: createdAt(),
    finishedAt: timestamp("finished_at"),
  },
  (t) => [index("games_player_scores_idx").on(t.playerId, t.status, t.difficulty, t.score)],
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
export const rounds = sqliteTable(
  "rounds",
  {
    gameId: text("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    /** 1-based round number. */
    number: integer("number").notNull(),
    /** Opaque, random ID the client uses to fetch the audio (/api/audio/{token}). */
    audioToken: text("audio_token").notNull(),
    trackId: integer("track_id").notNull(),
    bandId: integer("band_id").notNull(),
    options: text("options", { mode: "json" }).$type<RoundOption[]>().notNull(),
    correctIndex: integer("correct_index").notNull(),
    clipOffsetMs: integer("clip_offset_ms").notNull(),
    /** Signed Deezer preview URL, fetched fresh when the question was generated. */
    previewUrl: text("preview_url").notNull(),
    previewExpiresAt: timestamp("preview_expires_at").notNull(),
    answerIndex: integer("answer_index"),
    isCorrect: integer("is_correct", { mode: "boolean" }),
    answeredAt: timestamp("answered_at"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.number] }),
    uniqueIndex("rounds_audio_token_idx").on(t.audioToken),
  ],
);

export type Game = typeof games.$inferSelect;
export type Round = typeof rounds.$inferSelect;
