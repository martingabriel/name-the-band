import { z } from "zod";
import seed from "../data/metalcore-bands.json";
import type { Band } from "./tracks/types";

/**
 * The fixed list of bands the game uses: the 92 metalcore bands exported from
 * Artist Duel (src/data/metalcore-bands.json). No other bands are ever used.
 */
const seedSchema = z.object({
  genre: z.literal("Metalcore"),
  count: z.number().int(),
  bands: z
    .array(z.object({ name: z.string().min(1), deezerId: z.number().int().positive() }))
    .min(5),
});

function loadBands(): readonly Band[] {
  const parsed = seedSchema.parse(seed);
  const bands = parsed.bands.map((b) => ({ id: b.deezerId, name: b.name }));
  if (bands.length !== parsed.count) throw new Error("Band seed list: count does not match");
  if (new Set(bands.map((b) => b.id)).size !== bands.length) {
    throw new Error("Band seed list: duplicate Deezer IDs");
  }
  return Object.freeze(bands);
}

export const BANDS: readonly Band[] = loadBands();

const byId = new Map(BANDS.map((b) => [b.id, b]));

export function bandById(id: number): Band | undefined {
  return byId.get(id);
}
