import { BANDS } from "./bands";
import { getDb } from "./db/client";
import { runMigrations } from "./db/migrate";
import { databasePath } from "./db/open";
import { getTrackSource } from "./deezer/client";
import { loadAllBandTracks } from "./tracks/cache";

/** Applies pending migrations. Safe to run on every start. */
export function prepareDatabase(): void {
  runMigrations(getDb());
  console.log(`[startup] database ready at ${databasePath()}`);
}

/**
 * Loads every band's top tracks that are missing or older than 24 h, so the
 * first game starts without waiting for ~92 throttled Deezer requests.
 */
export async function warmCache(): Promise<void> {
  try {
    const started = Date.now();
    const { tracksByBand, failed } = await loadAllBandTracks(getDb(), getTrackSource(), BANDS);
    const lists = [...tracksByBand.values()];
    const total = lists.reduce((sum, t) => sum + t.length, 0);
    const playable = lists.filter((t) => t.length > 0).length;
    console.log(
      `[startup] cache warm: ${playable}/${BANDS.length} bands with tracks, ${total} tracks` +
        (failed.length ? `, ${failed.length} failed` : "") +
        ` (${Date.now() - started} ms)`,
    );
  } catch (error) {
    console.warn("[startup] cache warm-up failed:", (error as Error).message);
  }
}
