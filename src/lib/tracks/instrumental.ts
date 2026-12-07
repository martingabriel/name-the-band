import { z } from "zod";
import list from "../../data/instrumental-songs.json";
import { songKey } from "./song-key";

/**
 * Instrumental songs are left out of the game: without vocals they are rarely
 * recognizable. Two signals:
 *
 * 1. Labelled versions: "Sugar (Instrumental)", or an album like
 *    "Arms Instrumentals". Checked on every track, also new ones.
 * 2. Instrumental compositions with no label (e.g. August Burns Red's "Carol
 *    of the Bells"), listed in src/data/instrumental-songs.json. That list is
 *    generated from LRCLIB's `instrumental` flags by
 *    `npm run instrumentals`; the game never calls LRCLIB itself.
 */
const LABEL = /\binstrumentals?\b/i;

const listSchema = z.object({
  songs: z.array(z.object({ bandId: z.number().int(), title: z.string() })),
});

const listed = new Set(listSchema.parse(list).songs.map((s) => songKey(s.bandId, s.title)));

export function hasInstrumentalLabel(track: { title: string; albumTitle: string }): boolean {
  return LABEL.test(track.title) || LABEL.test(track.albumTitle);
}

export function isInstrumental(track: { bandId: number; title: string; albumTitle: string }) {
  return hasInstrumentalLabel(track) || listed.has(songKey(track.bandId, track.title));
}
