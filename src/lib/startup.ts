import { BANDS } from "./bands";
import { getConnection, getDb } from "./db/client";
import { getTrackSource } from "./deezer/client";
import { loadAllBandTracks } from "./tracks/cache";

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
 * Loads every band's top tracks that are missing or older than `maxAgeMs`
 * (default 24 h), so the first game starts without waiting for hundreds of throttled
 * Deezer requests.
 */
export async function warmCache(maxAgeMs?: number): Promise<{
  bands: number;
  tracks: number;
  failed: number;
}> {
  const { tracksByBand, failed } = await loadAllBandTracks(
    getDb(),
    getTrackSource(),
    BANDS,
    Date.now(),
    maxAgeMs,
  );
  const lists = [...tracksByBand.values()];
  return {
    bands: lists.filter((t) => t.length > 0).length,
    tracks: lists.reduce((sum, t) => sum + t.length, 0),
    failed: failed.length,
  };
}

/** warmCache() for server start: logs the outcome and never throws. */
export async function warmCacheAtStartup(): Promise<void> {
  try {
    const started = Date.now();
    const { bands, tracks, failed } = await warmCache();
    console.log(
      `[startup] cache warm: ${bands}/${BANDS.length} bands with tracks, ${tracks} tracks` +
        (failed ? `, ${failed} failed` : "") +
        ` (${Date.now() - started} ms)`,
    );
  } catch (error) {
    console.warn("[startup] cache warm-up failed:", (error as Error).message);
  }
}
