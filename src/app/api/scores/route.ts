import { handle, json, parse, requirePlayerId } from "@/lib/api/handler";
import { difficultySchema } from "@/lib/api/validation";
import { getDb } from "@/lib/db/client";
import { bestScores } from "@/lib/game/service";

/** The player's best finished games at one difficulty (?difficulty=easy|medium|hard). */
export function GET(request: Request) {
  return handle(async () => {
    const playerId = requirePlayerId(request);
    const difficulty = parse(
      difficultySchema,
      new URL(request.url).searchParams.get("difficulty") ?? "medium",
    );
    return json(await bestScores(getDb(), playerId, difficulty));
  });
}
