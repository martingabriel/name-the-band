import { handle, json, parse, requirePlayerId } from "@/lib/api/handler";
import { difficultySchema, genreSchema } from "@/lib/api/validation";
import { getDb } from "@/lib/db/client";
import { DEFAULT_GENRE } from "@/lib/game/config";
import { bestScores } from "@/lib/game/service";

/**
 * The player's best finished games of one genre at one difficulty
 * (?genre=metalcore|pop-punk|emo|nu-metal&difficulty=easy|medium|hard).
 */
export function GET(request: Request) {
  return handle(async () => {
    const playerId = requirePlayerId(request);
    const params = new URL(request.url).searchParams;
    const genre = parse(genreSchema, params.get("genre") ?? DEFAULT_GENRE);
    const difficulty = parse(difficultySchema, params.get("difficulty") ?? "medium");
    return json(await bestScores(getDb(), playerId, genre, difficulty));
  });
}
