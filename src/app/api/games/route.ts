import { gameDeps, handle, json, parseJson, requirePlayerId } from "@/lib/api/handler";
import { createGameBody } from "@/lib/api/validation";
import { createGame } from "@/lib/game/service";

/**
 * A genre's first game on an empty cache loads its bands from Deezer first: up
 * to about a minute for a decade playlist (130 artists). Vercel allows 300 s.
 */
export const maxDuration = 300;

/** Starts a game of the chosen genre and difficulty and returns its first question. */
export function POST(request: Request) {
  return handle(async () => {
    const playerId = requirePlayerId(request);
    const { genre, difficulty } = await parseJson(request, createGameBody);
    return json(await createGame(gameDeps(), { playerId, genre, difficulty }), 201);
  });
}
