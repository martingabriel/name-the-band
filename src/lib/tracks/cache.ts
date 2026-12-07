import { eq } from "drizzle-orm";
import type { TrackSource } from "../deezer/client";
import type { AppDatabase } from "../db/open";
import { bandTracks } from "../db/schema";
import { isInstrumental } from "./instrumental";
import { cachedTracksSchema, type Band, type CachedTrack } from "./types";

/** How long a band's top tracks are reused before asking Deezer again. */
export const TOP_TRACKS_TTL_MS = 24 * 60 * 60 * 1000;

/** Concurrent fetches of the same band share one request (within one server process). */
const inFlight = new Map<number, Promise<CachedTrack[]>>();

function readRow(row: { tracks: unknown; fetchedAt: Date } | undefined) {
  if (!row) return null;
  const parsed = cachedTracksSchema.safeParse(row.tracks);
  if (!parsed.success) return null;
  // Rows cached before a song was known to be instrumental are cleaned on read.
  return { tracks: parsed.data.filter((t) => !isInstrumental(t)), fetchedAt: row.fetchedAt };
}

function refresh(db: AppDatabase, source: TrackSource, bandId: number, now: number) {
  let pending = inFlight.get(bandId);
  if (!pending) {
    pending = (async () => {
      const tracks = await source.artistTopTracks(bandId);
      const fetchedAt = new Date(now);
      await db
        .insert(bandTracks)
        .values({ bandId, tracks, fetchedAt })
        .onConflictDoUpdate({ target: bandTracks.bandId, set: { tracks, fetchedAt } });
      return tracks;
    })().finally(() => inFlight.delete(bandId));
    inFlight.set(bandId, pending);
  }
  return pending;
}

/**
 * A band's cached top tracks, fetched from Deezer when missing or older than
 * 24 h. If Deezer fails, stale data is used rather than failing the game.
 */
export async function getBandTracks(
  db: AppDatabase,
  source: TrackSource,
  bandId: number,
  now: number = Date.now(),
): Promise<CachedTrack[]> {
  const [row] = await db.select().from(bandTracks).where(eq(bandTracks.bandId, bandId)).limit(1);
  const cached = readRow(row);
  if (cached && now - cached.fetchedAt.getTime() < TOP_TRACKS_TTL_MS) return cached.tracks;
  try {
    return await refresh(db, source, bandId, now);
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
 * Top tracks for every band, from one cache read plus Deezer requests for the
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
  const rows = new Map((await db.select().from(bandTracks)).map((r) => [r.bandId, readRow(r)]));
  const tracksByBand = new Map<number, CachedTrack[]>();
  const failed: number[] = [];
  await Promise.all(
    bands.map(async (band) => {
      const cached = rows.get(band.id);
      if (cached && now - cached.fetchedAt.getTime() < maxAgeMs) {
        tracksByBand.set(band.id, cached.tracks);
        return;
      }
      try {
        tracksByBand.set(band.id, await refresh(db, source, band.id, now));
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
