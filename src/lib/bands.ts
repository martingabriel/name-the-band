import { z } from "zod";
import noughtiesHits from "../data/00s-hits.json";
import eightiesMetalList from "../data/80s-metal-bands.json";
import eightiesHits from "../data/80s-hits.json";
import ninetiesHits from "../data/90s-hits.json";
import emoList from "../data/emo-bands.json";
import seed from "../data/metalcore-bands.json";
import nuMetalList from "../data/nu-metal-bands.json";
import popPunkList from "../data/pop-punk-bands.json";
import { GENRES, OPTIONS_PER_ROUND, TOTAL_ROUNDS, type FameTier, type Genre } from "./game/config";
import { songKey } from "./tracks/song-key";
import type { Band, CachedTrack } from "./tracks/types";

/**
 * The bands of each genre. A game uses only its genre's bands, for answers and
 * for wrong options. One band may be in several genres (Paramore is pop-punk
 * and emo).
 *
 * - Metalcore: the 92 bands exported from Artist Duel
 *   (src/data/metalcore-bands.json, kept as exported) minus the ones removed
 *   below, plus the ones added below.
 * - Pop-punk, emo, nu-metal and 80s metal: src/data/<genre>-bands.json. A band
 *   there may list albums; in that genre its songs then come only from those
 *   albums (nu-metal and 80s metal use this to keep to their era).
 * - 80s, 90s and 00s hits: src/data/<decade>-hits.json, playlists of 200 hits.
 *   Each artist lists its hits (songs) and the albums they were found on.
 */
const seedSchema = z.object({
  genre: z.literal("Metalcore"),
  count: z.number().int(),
  bands: z
    .array(z.object({ name: z.string().min(1), deezerId: z.number().int().positive() }))
    .min(5),
});

const genreListSchema = z.object({
  genre: z.string(),
  bands: z
    .array(
      z.strictObject({
        name: z.string().min(1),
        deezerId: z.number().int().positive(),
        /** Album title → Deezer album IDs of its editions. */
        albums: z.record(z.string(), z.array(z.number().int().positive()).min(1)).optional(),
        /** The only songs the band plays in this genre (titles; every release matches). */
        songs: z.array(z.string().min(1)).min(1).optional(),
      }),
    )
    .min(TOTAL_ROUNDS),
});

/** Bands taken out of the metalcore game on request (Deezer artist ID → name, for reference). */
export const REMOVED_BANDS: ReadonlyMap<number, string> = new Map([
  [108493, "Halestorm"],
  [4739350, "Jutes"],
  [74302, "Black Tide"],
  [7009, "Caliban"],
  // Too big for the metalcore game (Papa Roach and Disturbed stay in nu-metal).
  [89, "Papa Roach"],
  [406, "Avenged Sevenfold"],
  [2127, "Disturbed"],
  [2978, "Three Days Grace"],
  [5286, "Breaking Benjamin"],
  [3701, "Stone Sour"],
]);

/** Bands added to the metalcore game on request that are not in the Artist Duel export. */
export const ADDED_BANDS: readonly Band[] = [{ id: 7035, name: "RED" }];

/**
 * Bands limited to their N most popular songs (Deezer rank), on every
 * difficulty and in every genre they are in. Bands not listed use all their
 * songs. Deezer artist ID → limit.
 */
export const SONG_LIMITS: ReadonlyMap<number, { name: string; songs: number }> = new Map(
  (
    [
      // Metalcore (Black Veil Brides is in emo too)
      [3823, "As I Lay Dying", 10],
      [4501, "Atreyu", 15],
      [8156852, "Bad Wolves", 2],
      [443035, "Black Veil Brides", 2],
      [389793, "Bleed From Within", 5],
      [390473, "Bury Tomorrow", 20],
      [12551392, "Caskets", 1],
      [12882, "Escape the Fate", 10],
      [13652, "Fightstar", 3],
      [392120, "Fire From the Gods", 1],
      [158710, "Five Finger Death Punch", 2],
      [5424025, "From Ashes To New", 10],
      [10925070, "Holding Absence", 1],
      [17000, "Hollywood Undead", 15],
      [210223, "I See Stars", 2],
      [390124, "Ice Nine Kills", 25],
      [1004734, "Imminence", 25],
      [120, "In Flames", 3],
      [2124, "Killswitch Engage", 5],
      [14037861, "Light The Torch", 5],
      [4055815, "Lost Society", 1],
      [536, "Machine Head", 3],
      [14095, "Polaris", 10],
      [288299, "Pop Evil", 3],
      [7035, "RED", 5],
      [14973, "Sonic Syndicate", 2],
      [5987728, "The Raven Age", 3],
      // Nu-metal (taken out of metalcore; the limits were set there)
      [2127, "Disturbed", 5],
      [89, "Papa Roach", 10],
      // Pop-punk (some of these bands are in emo too)
      [1725, "Ramones", 5],
      [5634, "McFly", 3],
      [346, "Jimmy Eat World", 10],
      [8693, "Bowling for Soup", 3],
      [13170, "Mayday Parade", 10],
      [5506820, "Against The Current", 15],
      [472399, "Set It Off", 10],
      [215430, "We The Kings", 3],
      [66730, "The Maine", 10],
      [1777, "Zebrahead", 3],
      [946, "Brand New", 5],
      [944, "Alkaline Trio", 15],
      [7384, "Descendents", 1],
      [954, "MxPx", 1],
      [1277, "Relient K", 1],
      [2181, "Busted", 1],
      [2926, "The Academy Is...", 1],
      [4224, "The Ataris", 1],
      // Only "Here (In Your Arms)".
      [950, "hellogoodbye", 1],
    ] as const
  ).map(([id, name, songs]) => [id, { name, songs }]),
);

/**
 * Bands put in another fame group than their Deezer fans say, on request:
 * Five Finger Death Punch is big on Deezer but hardly metalcore, so it is as
 * rare an answer as the small bands; While She Sleeps should be heard often.
 */
export const FAME_TIER_OVERRIDES: ReadonlyMap<number, { name: string; tier: FameTier }> = new Map(
  (
    [
      [158710, "Five Finger Death Punch", "small"],
      [403781, "While She Sleeps", "big"],
    ] as const
  ).map(([id, name, tier]) => [id, { name, tier }]),
);

/**
 * Bands that play only the named songs, on every difficulty and in every genre
 * they are in. A title matches every release of the song ("Till I Die (Live)"
 * too). Deezer artist ID → titles.
 */
export const SONG_PICKS: ReadonlyMap<number, { name: string; titles: readonly string[] }> = new Map(
  ([[6043452, "Wildways", ["Till I Die"]]] as const).map(([id, name, titles]) => [
    id,
    { name, titles },
  ]),
);

function metalcoreBands(): Band[] {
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
  return [...all.filter((b) => !REMOVED_BANDS.has(b.id)), ...ADDED_BANDS];
}

function genreBands(list: unknown): Band[] {
  const parsed = genreListSchema.parse(list);
  return parsed.bands.map((b) => {
    const band: Band = { id: b.deezerId, name: b.name };
    if (b.albums) band.albums = [...new Set(Object.values(b.albums).flat())];
    if (b.songs) band.songs = b.songs;
    return band;
  });
}

function loadGenres(): Record<Genre, readonly Band[]> {
  const genres: Record<Genre, Band[]> = {
    metalcore: metalcoreBands(),
    "pop-punk": genreBands(popPunkList),
    emo: genreBands(emoList),
    "nu-metal": genreBands(nuMetalList),
    "80s-metal": genreBands(eightiesMetalList),
    "80s": genreBands(eightiesHits),
    "90s": genreBands(ninetiesHits),
    "00s": genreBands(noughtiesHits),
  };
  const names = new Map<number, string>();
  for (const genre of GENRES) {
    const bands = genres[genre];
    if (new Set(bands.map((b) => b.id)).size !== bands.length) {
      throw new Error(`${genre}: duplicate Deezer IDs`);
    }
    if (bands.length < Math.max(TOTAL_ROUNDS, OPTIONS_PER_ROUND)) {
      throw new Error(`${genre}: too few bands for a game`);
    }
    for (const band of bands) {
      const known = names.get(band.id);
      if (known !== undefined && known !== band.name) {
        throw new Error(`Band ${band.id} is "${known}" in one genre and "${band.name}" in another`);
      }
      names.set(band.id, band.name);
    }
  }
  for (const [id, { name }] of SONG_LIMITS) {
    if (names.get(id) !== name) {
      throw new Error(`Song limit for ${name} (${id}): no such band in the game`);
    }
  }
  for (const [id, { name }] of FAME_TIER_OVERRIDES) {
    if (names.get(id) !== name) {
      throw new Error(`Fame group for ${name} (${id}): no such band in the game`);
    }
  }
  for (const [id, { name }] of SONG_PICKS) {
    if (names.get(id) !== name) {
      throw new Error(`Song picks for ${name} (${id}): no such band in the game`);
    }
    if (SONG_LIMITS.has(id)) throw new Error(`${name} has both a song limit and song picks`);
  }
  return Object.freeze(
    Object.fromEntries(GENRES.map((g) => [g, Object.freeze(genres[g])])) as Record<
      Genre,
      readonly Band[]
    >,
  );
}

/** Each genre's bands, with the albums the genre allows for a band (if it limits them). */
export const GENRE_BANDS: Readonly<Record<Genre, readonly Band[]>> = loadGenres();

/**
 * Every band of every genre, once: what the track cache fetches. A band's
 * `albums` here are all the albums any of its genres uses.
 */
export const BANDS: readonly Band[] = (() => {
  const byId = new Map<number, Band>();
  for (const band of GENRES.flatMap((g) => GENRE_BANDS[g])) {
    const known = byId.get(band.id);
    const albums = [...new Set([...(known?.albums ?? []), ...(band.albums ?? [])])];
    byId.set(
      band.id,
      albums.length ? { id: band.id, name: band.name, albums } : { id: band.id, name: band.name },
    );
  }
  return Object.freeze([...byId.values()]);
})();

const cacheBandById = new Map(BANDS.map((b) => [b.id, b]));

/**
 * A genre's bands as the track cache knows them (with the albums of all their
 * genres), so loading one genre never refetches a band another genre cached.
 */
export function cacheBands(genre: Genre): Band[] {
  return GENRE_BANDS[genre].map((b) => cacheBandById.get(b.id) ?? b);
}

/**
 * A band's songs as a genre uses them: only from the band's albums if it lists
 * any, only its songs in the genre if it lists them (else its SONG_PICKS, if
 * any), one release per song (the most
 * popular), most popular first, and cut to the band's song limit if it has one.
 */
export function songPool(band: Band, tracks: readonly CachedTrack[]): CachedTrack[] {
  const albums = band.albums ? new Set(band.albums) : null;
  const titles = band.songs ?? SONG_PICKS.get(band.id)?.titles;
  const picked = titles ? new Set(titles.map((t) => songKey(band.id, t))) : null;
  const bySong = new Map<string, CachedTrack>();
  for (const track of tracks) {
    if (albums && !albums.has(track.albumId)) continue;
    const key = songKey(band.id, track.title);
    if (picked && !picked.has(key)) continue;
    const existing = bySong.get(key);
    if (!existing || existing.rank < track.rank) bySong.set(key, track);
  }
  const sorted = [...bySong.values()].sort((a, b) => b.rank - a.rank);
  const limit = SONG_LIMITS.get(band.id)?.songs;
  return limit === undefined ? sorted : sorted.slice(0, limit);
}

/** songPool() for every band of a genre. */
export function songPools(
  bands: readonly Band[],
  tracksByBand: ReadonlyMap<number, readonly CachedTrack[]>,
): Map<number, CachedTrack[]> {
  return new Map(bands.map((band) => [band.id, songPool(band, tracksByBand.get(band.id) ?? [])]));
}
