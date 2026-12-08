import { eq } from "drizzle-orm";
import type { TrackSource } from "../deezer/client";
import type { AppDatabase } from "../db/open";
import { bandTracks } from "../db/schema";
import { isInstrumental } from "./instrumental";
import { displayTitle, isMarkedCover } from "./song-key";
import { cachedTracksSchema, type Band, type CachedTrack } from "./types";

/** How long a band's tracks are reused before asking Deezer again. */
export const TOP_TRACKS_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * What was fetched for a band: its top tracks plus its albums, if it has any.
 * A cached row fetched for a different list (albums added or removed) is
 * fetched again.
 */
export function sourceKey(band: Band): string {
  const albums = [...new Set(band.albums ?? [])].sort((a, b) => a - b);
  return albums.length ? `top+${albums.join(",")}` : "top";
}

interface Row {
  tracks: unknown;
  fetchedAt: Date;
  source: string;
}

interface Cached {
  tracks: CachedTrack[];
  fetchedAt: Date;
  /** Fetched for the band's current album list (otherwise only a fallback). */
  current: boolean;
}

function readRow(row: Row | undefined, band: Band): Cached | null {
  if (!row) return null;
  // Rows from before tracks carried their album ID fail here and are fetched again.
  const parsed = cachedTracksSchema.safeParse(row.tracks);
  if (!parsed.success) return null;
  return {
    // Rows cached before these filters existed are cleaned on read: instrumentals
    // and marked covers dropped, release notes ("(2008 Remaster)") taken off titles.
    tracks: parsed.data
      .filter((t) => !isInstrumental(t) && !isMarkedCover(t.title))
      .map((t) => ({ ...t, title: displayTitle(t.title) })),
    fetchedAt: row.fetchedAt,
    current: row.source === sourceKey(band),
  };
}

const isFresh = (cached: Cached, now: number, maxAgeMs: number): boolean =>
  cached.current && now - cached.fetchedAt.getTime() < maxAgeMs;

/** The band's top tracks plus the tracks of its albums, each track once, most popular first. */
async function fetchTracks(source: TrackSource, band: Band): Promise<CachedTrack[]> {
  const lists = await Promise.all([
    source.artistTopTracks(band.id),
    ...[...new Set(band.albums ?? [])].map((albumId) => source.albumTracks(band.id, albumId)),
  ]);
  const byId = new Map<number, CachedTrack>();
  for (const track of lists.flat()) if (!byId.has(track.id)) byId.set(track.id, track);
  return [...byId.values()].sort((a, b) => b.rank - a.rank);
}

/** Concurrent fetches of the same band share one request (within one server process). */
const inFlight = new Map<string, Promise<CachedTrack[]>>();

function refresh(db: AppDatabase, source: TrackSource, band: Band, now: number) {
  const fetched = sourceKey(band);
  const key = `${band.id}:${fetched}`;
  let pending = inFlight.get(key);
  if (!pending) {
    pending = (async () => {
      const tracks = await fetchTracks(source, band);
      const row = { tracks, fetchedAt: new Date(now), source: fetched };
      await db
        .insert(bandTracks)
        .values({ bandId: band.id, ...row })
        .onConflictDoUpdate({ target: bandTracks.bandId, set: row });
      return tracks;
    })().finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  return pending;
}

/**
 * A band's cached tracks, fetched from Deezer when missing or older than 24 h.
 * If Deezer fails, stale data is used rather than failing the game.
 */
export async function getBandTracks(
  db: AppDatabase,
  source: TrackSource,
  band: Band,
  now: number = Date.now(),
): Promise<CachedTrack[]> {
  const [row] = await db.select().from(bandTracks).where(eq(bandTracks.bandId, band.id)).limit(1);
  const cached = readRow(row, band);
  if (cached && isFresh(cached, now, TOP_TRACKS_TTL_MS)) return cached.tracks;
  try {
    return await refresh(db, source, band, now);
  } catch (error) {
    if (cached) return cached.tracks;
    throw error;
  }
}

export interface LoadResult {
  tracksByBand: Map<number, CachedTrack[]>;
  /** Bands that have no usable data (never fetched successfully). */
  failed: number[];
}

/**
 * Tracks for every band, from one cache read plus Deezer requests for the
 * missing or stale ones (throttled by the Deezer client). `maxAgeMs` is how old
 * a cached band may be before it is fetched again (the scheduled refresh passes
 * less than 24 h, so the cache never goes stale while players are waiting).
 */
export async function loadAllBandTracks(
  db: AppDatabase,
  source: TrackSource,
  bands: readonly Band[],
  now: number = Date.now(),
  maxAgeMs: number = TOP_TRACKS_TTL_MS,
): Promise<LoadResult> {
  const rows = new Map((await db.select().from(bandTracks)).map((r) => [r.bandId, r]));
  const tracksByBand = new Map<number, CachedTrack[]>();
  const failed: number[] = [];
  await Promise.all(
    bands.map(async (band) => {
      const cached = readRow(rows.get(band.id), band);
      if (cached && isFresh(cached, now, maxAgeMs)) {
        tracksByBand.set(band.id, cached.tracks);
        return;
      }
      try {
        tracksByBand.set(band.id, await refresh(db, source, band, now));
      } catch (error) {
        if (cached) tracksByBand.set(band.id, cached.tracks);
        else {
          failed.push(band.id);
          console.warn(`[tracks] could not load ${band.name}:`, (error as Error).message);
        }
      }
    }),
  );
  return { tracksByBand, failed };
}
