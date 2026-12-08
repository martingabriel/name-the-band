/**
 * Finds instrumental songs among every band's cached top tracks and writes
 * src/data/instrumental-songs.json. `npm run instrumentals`
 *
 * Name bands to check only those and merge the result into the existing list, e.g.
 * `npm run instrumentals -- RED "Some Band"` (the full run takes about half an hour).
 *
 * Deezer has no "instrumental" flag, so this asks LRCLIB (lrclib.net, a free
 * lyrics database) about each song. A song counts as instrumental when most
 * LRCLIB entries with the same artist and title (at least 75 %) are marked
 * `instrumental`.
 * Songs LRCLIB doesn't know are kept. Labelled versions ("… (Instrumental)")
 * are caught at runtime and skipped here.
 */
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { BANDS } from "../src/lib/bands";
import { DeezerTrackSource } from "../src/lib/deezer/client";
import { connect } from "../src/lib/db/open";
import { loadAllBandTracks } from "../src/lib/tracks/cache";
import { hasInstrumentalLabel } from "../src/lib/tracks/instrumental";
import { normalizeTitle } from "../src/lib/tracks/song-key";

const OUT = path.resolve(import.meta.dirname, "../src/data/instrumental-songs.json");
const CONCURRENCY = 3;
/**
 * Share of matching LRCLIB entries that must say "instrumental". A bare
 * majority misfired on sung songs (7 of 13 votes), so a clear one is required.
 */
export const MIN_INSTRUMENTAL_SHARE = 0.75;

const hitsSchema = z.array(
  z.object({
    trackName: z.string().nullable(),
    artistName: z.string().nullable(),
    instrumental: z.boolean(),
  }),
);

const normalizeArtist = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "");

async function lrclib(artist: string, title: string) {
  const query = new URLSearchParams({ artist_name: artist, track_name: title });
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const response = await fetch(`https://lrclib.net/api/search?${query}`, {
        headers: { "User-Agent": "name-that-band/0.1 (instrumental check, run by hand)" },
        signal: AbortSignal.timeout(15_000),
      });
      if (response.ok) return hitsSchema.parse(await response.json());
      if (response.status !== 429 && response.status < 500) return [];
    } catch {
      // Network error: retry below.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
  }
  throw new Error(`LRCLIB kept failing for ${artist} – ${title}`);
}

type ListedSong = { bandId: number; band: string; title: string; votes: string };

async function main() {
  const only = process.argv.slice(2).map(normalizeArtist);
  const bands = only.length ? BANDS.filter((b) => only.includes(normalizeArtist(b.name))) : BANDS;
  if (only.length && bands.length !== only.length) {
    throw new Error(`Not all named bands are in the game: ${process.argv.slice(2).join(", ")}`);
  }
  const previous: { checked: number; unknown: number; songs: ListedSong[] } = fs.existsSync(OUT)
    ? JSON.parse(fs.readFileSync(OUT, "utf8"))
    : { checked: 0, unknown: 0, songs: [] };
  const connection = connect({ forMigrations: true });
  let tracksByBand;
  try {
    await connection.migrate();
    ({ tracksByBand } = await loadAllBandTracks(connection.db, new DeezerTrackSource(), BANDS));
  } finally {
    await connection.close();
  }

  // Each song once, even when the cache holds several releases of it.
  const jobs = bands.flatMap((band) => {
    const songs = new Map<string, string>();
    for (const t of tracksByBand.get(band.id) ?? []) {
      if (!hasInstrumentalLabel(t)) songs.set(normalizeTitle(t.title), t.title);
    }
    return [...songs.values()].map((title) => ({ band, title }));
  });
  console.log(`Checking ${jobs.length} songs on LRCLIB…`);

  const found: ListedSong[] = [];
  let unknown = 0;
  let done = 0;
  let next = 0;
  async function worker() {
    while (next < jobs.length) {
      const { band, title } = jobs[next++]!;
      const base = title.replace(/\s*[([].*$/, "").trim() || title;
      const hits = (await lrclib(band.name, base)).filter(
        (h) =>
          h.artistName !== null &&
          h.trackName !== null &&
          normalizeArtist(h.artistName).includes(normalizeArtist(band.name)) &&
          normalizeTitle(h.trackName) === normalizeTitle(title),
      );
      if (hits.length === 0) unknown++;
      const instrumental = hits.filter((h) => h.instrumental).length;
      if (hits.length > 0 && instrumental >= hits.length * MIN_INSTRUMENTAL_SHARE) {
        found.push({
          bandId: band.id,
          band: band.name,
          title,
          votes: `${instrumental}/${hits.length}`,
        });
        console.log(`  instrumental: ${band.name} – ${title} (${instrumental}/${hits.length})`);
      }
      if (++done % 200 === 0) console.log(`  ${done}/${jobs.length}`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  // A partial run replaces the checked bands' entries and keeps everyone else's.
  const checkedIds = new Set(bands.map((b) => b.id));
  const songs = [
    ...(only.length ? previous.songs.filter((s) => !checkedIds.has(s.bandId)) : []),
    ...found,
  ].sort((a, b) => a.band.localeCompare(b.band) || a.title.localeCompare(b.title));
  const output = {
    source: "lrclib.net (at least 75 % of matching entries marked instrumental)",
    generatedAt: new Date().toISOString(),
    checked: (only.length ? previous.checked : 0) + jobs.length,
    unknown: (only.length ? previous.unknown : 0) + unknown,
    songs,
  };
  fs.writeFileSync(OUT, JSON.stringify(output, null, 2) + "\n");
  console.log(
    `\n${found.length} instrumental songs in ${jobs.length} checked ` +
      `(${unknown} unknown to LRCLIB); ${songs.length} on the list → ${OUT}`,
  );
}

void main();
