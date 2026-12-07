import { gameDeps, handle, json, parse, requirePlayerId } from "@/lib/api/handler";
import { gameIdSchema, roundNumberSchema } from "@/lib/api/validation";
import { getQuestion } from "@/lib/game/service";

/** The first game on an empty database loads every band from Deezer (about 10 s). */
export const maxDuration = 60;

/**
 * A round's question (options and opaque audio URL, never the answer). The
 * next round becomes available once the current one is answered.
 */
export function GET(request: Request, ctx: RouteContext<"/api/games/[id]/rounds/[round]">) {
  return handle(async () => {
    const playerId = requirePlayerId(request);
    const params = await ctx.params;
    const gameId = parse(gameIdSchema, params.id);
    const number = parse(roundNumberSchema, params.round);
    return json(await getQuestion(gameDeps(), { gameId, playerId, number }));
  });
}
