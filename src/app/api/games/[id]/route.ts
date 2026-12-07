import { handle, json, parse, requirePlayerId } from "@/lib/api/handler";
import { gameIdSchema } from "@/lib/api/validation";
import { getDb } from "@/lib/db/client";
import { getGame } from "@/lib/game/service";

/** Game state with the answered rounds (for resuming and for the end screen). */
export function GET(request: Request, ctx: RouteContext<"/api/games/[id]">) {
  return handle(async () => {
    const playerId = requirePlayerId(request);
    const gameId = parse(gameIdSchema, (await ctx.params).id);
    return json(await getGame(getDb(), gameId, playerId));
  });
}
