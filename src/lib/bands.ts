import { z } from "zod";
import seed from "../data/metalcore-bands.json";
import type { Band } from "./tracks/types";

/**
 * The bands the game uses: the 92 metalcore bands exported from Artist Duel
 * (src/data/metalcore-bands.json, kept as exported) minus the ones removed
 * below. No other bands are ever used.
 */
const seedSchema = z.object({
  genre: z.literal("Metalcore"),
  count: z.number().int(),
  bands: z
    .array(z.object({ name: z.string().min(1), deezerId: z.number().int().positive() }))
    .min(5),
});

/** Bands taken out of the game on request (Deezer artist ID → name, for reference). */
export const REMOVED_BANDS: ReadonlyMap<number, string> = new Map([
  [108493, "Halestorm"],
  [4739350, "Jutes"],
  [74302, "Black Tide"],
]);

function loadBands(): readonly Band[] {
  const parsed = seedSchema.parse(seed);
  const all = parsed.bands.map((b) => ({ id: b.deezerId, name: b.name }));
  if (all.length !== parsed.count) throw new Error("Band seed list: count does not match");
  if (new Set(all.map((b) => b.id)).size !== all.length) {
    throw new Error("Band seed list: duplicate Deezer IDs");
  }
  for (const [id, name] of REMOVED_BANDS) {
    if (!all.some((b) => b.id === id && b.name === name)) {
      throw new Error(`Band seed list: removed band ${name} (${id}) is not in the list`);
    }
  }
  return Object.freeze(all.filter((b) => !REMOVED_BANDS.has(b.id)));
}

export const BANDS: readonly Band[] = loadBands();

const byId = new Map(BANDS.map((b) => [b.id, b]));

export function bandById(id: number): Band | undefined {
  return byId.get(id);
}
