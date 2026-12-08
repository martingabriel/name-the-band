import { gameDeps, handle, json, parseJson, requirePlayerId } from "@/lib/api/handler";
import { createGameBody } from "@/lib/api/validation";
import { createGame } from "@/lib/game/service";

/** The first game of a genre on an empty database loads its bands from Deezer (10–20 s). */
export const maxDuration = 60;

/** Starts a game of the chosen genre and difficulty and returns its first question. */
export function POST(request: Request) {
  return handle(async () => {
    const playerId = requirePlayerId(request);
    const { genre, difficulty } = await parseJson(request, createGameBody);
    return json(await createGame(gameDeps(), { playerId, genre, difficulty }), 201);
  });
}
