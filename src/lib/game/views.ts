/**
 * JSON shapes the API returns. Shared by server and client, so keep this file
 * free of server-only imports. A question never contains its answer: the
 * correct option, track ID and cover are only sent after the round is answered.
 */
import type { Difficulty, Genre } from "./config";

export interface OptionView {
  index: number;
  bandName: string;
  title: string;
}

export interface QuestionView {
  gameId: string;
  round: number;
  totalRounds: number;
  /** Opaque audio URL (/api/audio/{token}); says nothing about the track. */
  audioUrl: string;
  clipOffsetMs: number;
  clipMs: number;
  options: OptionView[];
}

export interface RevealView {
  bandName: string;
  title: string;
  albumTitle: string;
  coverUrl: string | null;
}

export interface RoundResultView {
  round: number;
  correct: boolean;
  answerIndex: number;
  correctIndex: number;
  options: OptionView[];
  /** Guess time in ms: from the clip's first play to the answer (null in old games). */
  timeMs: number | null;
  answer: RevealView;
}

export interface GameStatsView {
  score: number;
  streak: number;
  bestStreak: number;
  /** Sum of the answered rounds' guess times (null for games from before times were kept). */
  totalTimeMs: number | null;
  finished: boolean;
}

export interface GameView extends GameStatsView {
  id: string;
  genre: Genre;
  difficulty: Difficulty;
  clipMs: number;
  maxReplays: number;
  totalRounds: number;
  createdAt: string;
  finishedAt: string | null;
  /** The round to play next, or null when the game is over. */
  nextRound: number | null;
  /** Answered rounds, in order. */
  results: RoundResultView[];
}

export interface CreatedGameView {
  game: GameView;
  question: QuestionView;
}

export interface AnswerView extends GameStatsView {
  result: RoundResultView;
}

export interface ScoreEntryView {
  gameId: string;
  genre: Genre;
  difficulty: Difficulty;
  score: number;
  totalRounds: number;
  bestStreak: number;
  totalTimeMs: number | null;
  finishedAt: string;
}

export interface ScoresView {
  genre: Genre;
  difficulty: Difficulty;
  entries: ScoreEntryView[];
  gamesPlayed: number;
  averageScore: number | null;
}

export type ApiErrorCode =
  | "invalid_request"
  | "missing_player"
  | "not_found"
  | "round_not_available"
  | "game_finished"
  | "not_enough_tracks"
  | "source_unavailable"
  | "internal_error";

export interface ApiError {
  error: { code: ApiErrorCode; message: string };
}
