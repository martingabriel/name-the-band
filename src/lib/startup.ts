import { BANDS } from "./bands";
import { getConnection, getDb } from "./db/client";
import { getTrackSource } from "./deezer/client";
import { loadAllBandTracks, staleBands, TOP_TRACKS_TTL_MS } from "./tracks/cache";

/**
 * Opens the database and applies pending migrations (safe to run on every
 * start). On Vercel, migrations run during the build instead (npm run
 * db:migrate), so cold starts don't pay for them.
 */
export async function prepareDatabase(): Promise<void> {
  const connection = getConnection();
  if (!process.env.VERCEL) await connection.migrate();
  console.log(`[startup] database ready (${connection.kind})`);
}

/**
 * Bands a warm-up loads at once. A band takes 2–8 requests; 4 bands keep the
 * Deezer throttle (40 per 5 s) busy while players' games wait behind only a
 * dozen or so warm-up requests.
 */
const WARM_CONCURRENCY = 4;

/**
 * Loads the tracks of every band whose cache entry is missing or older than
 * `maxAgeMs` (default: the cache TTL), so games start without waiting for
 * hundreds of throttled Deezer requests. With `limit`, only that many bands,
 * the stalest first (the scheduled refresh must fit in one function run).
 */
export async function warmCache(
  maxAgeMs: number = TOP_TRACKS_TTL_MS,
  limit: number = Infinity,
): Promise<{ bands: number; tracks: number; failed: number; remaining: number }> {
  const db = getDb();
  const now = Date.now();
  const stale = await staleBands(db, BANDS, now, maxAgeMs);
  const batch = stale.slice(0, limit);
  const { tracksByBand, failed } = await loadAllBandTracks(
    db,
    getTrackSource(),
    batch,
    now,
    maxAgeMs,
    WARM_CONCURRENCY,
  );
  const lists = [...tracksByBand.values()];
  return {
    bands: lists.filter((t) => t.length > 0).length,
    tracks: lists.reduce((sum, t) => sum + t.length, 0),
    failed: failed.length,
    remaining: stale.length - batch.length,
  };
}

/** warmCache() for server start: logs the outcome and never throws. */
export async function warmCacheAtStartup(): Promise<void> {
  try {
    const started = Date.now();
    const { bands, tracks, failed } = await warmCache();
    console.log(
      `[startup] cache warm: ${bands} stale of ${BANDS.length} bands refreshed, ${tracks} tracks` +
        (failed ? `, ${failed} failed` : "") +
        ` (${Date.now() - started} ms)`,
    );
  } catch (error) {
    console.warn("[startup] cache warm-up failed:", (error as Error).message);
  }
}
