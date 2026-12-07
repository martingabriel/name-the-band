import "server-only";
import type { z } from "zod";
import { getDb } from "../db/client";
import { getTrackSource } from "../deezer/client";
import { GameError, type GameDeps } from "../game/service";
import type { ApiError, ApiErrorCode } from "../game/views";
import { PLAYER_HEADER, playerIdSchema } from "./validation";

const STATUS: Record<ApiErrorCode, number> = {
  invalid_request: 400,
  missing_player: 400,
  not_found: 404,
  round_not_available: 409,
  game_finished: 409,
  not_enough_tracks: 503,
  source_unavailable: 503,
  internal_error: 500,
};

/** Responses must never be cached: they depend on the player and on game state. */
export const NO_STORE = { "cache-control": "no-store" };

export function errorResponse(code: ApiErrorCode, message: string): Response {
  const body: ApiError = { error: { code, message } };
  return Response.json(body, { status: STATUS[code], headers: NO_STORE });
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

export function gameDeps(): GameDeps {
  return { db: getDb(), source: getTrackSource() };
}

export function requirePlayerId(request: Request): string {
  const parsed = playerIdSchema.safeParse(request.headers.get(PLAYER_HEADER));
  if (!parsed.success) {
    throw new GameError("missing_player", `Missing or invalid ${PLAYER_HEADER} header.`);
  }
  return parsed.data;
}

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new GameError("invalid_request", parsed.error.issues.map((i) => i.message).join("; "));
  }
  return parsed.data;
}

export async function parseJson<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<z.infer<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new GameError("invalid_request", "The request body must be JSON.");
  }
  return parse(schema, body);
}

/** Runs a route body and maps known errors to JSON error responses. */
export async function handle(fn: () => Promise<Response> | Response): Promise<Response> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof GameError) return errorResponse(error.code, error.message);
    console.error("[api] unexpected error:", error);
    return errorResponse("internal_error", "Something went wrong. Please try again.");
  }
}
