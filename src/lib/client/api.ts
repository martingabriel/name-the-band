"use client";

import type { Difficulty, Genre } from "../game/config";
import type {
  AnswerView,
  ApiError,
  CreatedGameView,
  GameView,
  QuestionView,
  ScoresView,
} from "../game/views";
import { getPlayerId } from "./player";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError["error"] };

const NETWORK_ERROR: ApiError["error"] = {
  code: "internal_error",
  message: "Couldn't reach the server. Check your connection.",
};

async function request<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  try {
    const response = await fetch(path, {
      ...init,
      headers: {
        "x-player-id": getPlayerId(),
        ...(init.body ? { "content-type": "application/json" } : {}),
      },
      cache: "no-store",
    });
    const json: unknown = await response.json().catch(() => null);
    if (response.ok) return { ok: true, data: json as T };
    if (json && typeof json === "object" && "error" in json) {
      return { ok: false, error: (json as ApiError).error };
    }
    return { ok: false, error: NETWORK_ERROR };
  } catch {
    return { ok: false, error: NETWORK_ERROR };
  }
}

const post = <T>(path: string, body: unknown) =>
  request<T>(path, { method: "POST", body: JSON.stringify(body) });

export const api = {
  createGame: (genre: Genre, difficulty: Difficulty) =>
    post<CreatedGameView>("/api/games", { genre, difficulty }),
  game: (gameId: string) => request<GameView>(`/api/games/${gameId}`),
  question: (gameId: string, round: number) =>
    request<QuestionView>(`/api/games/${gameId}/rounds/${round}`),
  /** The clip started playing: the server starts timing the guess. */
  startRound: (gameId: string, round: number) =>
    post<{ started: true }>(`/api/games/${gameId}/rounds/${round}/start`, {}),
  answer: (gameId: string, round: number, optionIndex: number) =>
    post<AnswerView>(`/api/games/${gameId}/answer`, { round, optionIndex }),
  scores: (genre: Genre, difficulty: Difficulty) =>
    request<ScoresView>(`/api/scores?genre=${genre}&difficulty=${difficulty}`),
};

/**
 * Hand-off from the start screen to the game screen: the created game and its
 * first question, so the game screen needn't fetch them again.
 */
const handoff = new Map<string, CreatedGameView>();

export const createdGames = {
  put: (view: CreatedGameView) => {
    handoff.clear();
    handoff.set(view.game.id, view);
  },
  get: (gameId: string) => handoff.get(gameId),
};
