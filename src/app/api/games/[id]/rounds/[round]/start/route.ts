import { handle, json, parse, requirePlayerId } from "@/lib/api/handler";
import { gameIdSchema, roundNumberSchema } from "@/lib/api/validation";
import { getDb } from "@/lib/db/client";
import { startRound } from "@/lib/game/service";

/** Reports that the round's clip started playing: the guess time is measured from here. */
export function POST(request: Request, ctx: RouteContext<"/api/games/[id]/rounds/[round]/start">) {
  return handle(async () => {
    const playerId = requirePlayerId(request);
    const params = await ctx.params;
    const gameId = parse(gameIdSchema, params.id);
    const round = parse(roundNumberSchema, params.round);
    return json(await startRound(getDb(), { gameId, playerId, round }));
  });
}
