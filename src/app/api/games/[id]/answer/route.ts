import { handle, json, parse, parseJson, requirePlayerId } from "@/lib/api/handler";
import { answerBody, gameIdSchema } from "@/lib/api/validation";
import { getDb } from "@/lib/db/client";
import { answerRound } from "@/lib/game/service";

/** Answers a round; the response reveals the correct option and the song. */
export function POST(request: Request, ctx: RouteContext<"/api/games/[id]/answer">) {
  return handle(async () => {
    const playerId = requirePlayerId(request);
    const gameId = parse(gameIdSchema, (await ctx.params).id);
    const body = await parseJson(request, answerBody);
    return json(await answerRound(getDb(), { gameId, playerId, ...body }));
  });
}
