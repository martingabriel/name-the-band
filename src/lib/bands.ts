import { z } from "zod";
import seed from "../data/metalcore-bands.json";
import type { Band, CachedTrack } from "./tracks/types";

/**
 * The bands the game uses: the 92 metalcore bands exported from Artist Duel
 * (src/data/metalcore-bands.json, kept as exported) minus the ones removed
 * below, plus the ones added below. No other bands are ever used.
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
  [7009, "Caliban"],
]);

/** Bands added on request that are not in the Artist Duel export (Deezer artist ID, name). */
export const ADDED_BANDS: readonly Band[] = [{ id: 7035, name: "RED" }];

/**
 * Bands limited to their N most popular songs (Deezer rank), on every
 * difficulty. Bands not listed use all their songs. Deezer artist ID → limit.
 */
export const SONG_LIMITS: ReadonlyMap<number, { name: string; songs: number }> = new Map(
  (
    [
      [3823, "As I Lay Dying", 10],
      [4501, "Atreyu", 15],
      [406, "Avenged Sevenfold", 20],
      [8156852, "Bad Wolves", 2],
      [443035, "Black Veil Brides", 10],
      [389793, "Bleed From Within", 5],
      [5286, "Breaking Benjamin", 7],
      [390473, "Bury Tomorrow", 20],
      [2127, "Disturbed", 5],
      [12882, "Escape the Fate", 10],
      [13652, "Fightstar", 10],
      [392120, "Fire From the Gods", 2],
      [158710, "Five Finger Death Punch", 15],
      [5424025, "From Ashes To New", 10],
      [10925070, "Holding Absence", 2],
      [17000, "Hollywood Undead", 15],
      [210223, "I See Stars", 2],
      [390124, "Ice Nine Kills", 25],
      [1004734, "Imminence", 25],
      [120, "In Flames", 15],
      [2124, "Killswitch Engage", 15],
      [14037861, "Light The Torch", 5],
      [4055815, "Lost Society", 5],
      [536, "Machine Head", 5],
      [89, "Papa Roach", 10],
      [14095, "Polaris", 10],
      [288299, "Pop Evil", 3],
      [14973, "Sonic Syndicate", 2],
      [3701, "Stone Sour", 5],
      [5987728, "The Raven Age", 5],
      [2978, "Three Days Grace", 15],
      [6043452, "Wildways", 3],
    ] as const
  ).map(([id, name, songs]) => [id, { name, songs }]),
);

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
  for (const added of ADDED_BANDS) {
    if (all.some((b) => b.id === added.id)) {
      throw new Error(`Added band ${added.name} (${added.id}) is already in the seed list`);
    }
  }
  const bands = [...all.filter((b) => !REMOVED_BANDS.has(b.id)), ...ADDED_BANDS];
  for (const [id, { name }] of SONG_LIMITS) {
    if (!bands.some((b) => b.id === id && b.name === name)) {
      throw new Error(`Song limit for ${name} (${id}): no such band in the game`);
    }
  }
  return Object.freeze(bands);
}

export const BANDS: readonly Band[] = loadBands();

const byId = new Map(BANDS.map((b) => [b.id, b]));

export function bandById(id: number): Band | undefined {
  return byId.get(id);
}

/** A band's songs as the game uses them: most popular first, cut to its limit if it has one. */
export function songPool(bandId: number, tracks: readonly CachedTrack[]): CachedTrack[] {
  const sorted = [...tracks].sort((a, b) => b.rank - a.rank);
  const limit = SONG_LIMITS.get(bandId)?.songs;
  return limit === undefined ? sorted : sorted.slice(0, limit);
}

/** songPool() for every band. */
export function songPools(
  tracksByBand: ReadonlyMap<number, readonly CachedTrack[]>,
): Map<number, CachedTrack[]> {
  return new Map([...tracksByBand].map(([bandId, tracks]) => [bandId, songPool(bandId, tracks)]));
}
