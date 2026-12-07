import { gameDeps, handle, json, parseJson, requirePlayerId } from "@/lib/api/handler";
import { createGameBody } from "@/lib/api/validation";
import { createGame } from "@/lib/game/service";

/** The first game on an empty database loads every band from Deezer (about 10 s). */
export const maxDuration = 60;

/** Starts a game at the chosen difficulty and returns its first question. */
export function POST(request: Request) {
  return handle(async () => {
    const playerId = requirePlayerId(request);
    const { difficulty } = await parseJson(request, createGameBody);
    return json(await createGame(gameDeps(), { playerId, difficulty }), 201);
  });
}
