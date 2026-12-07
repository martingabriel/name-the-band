/**
 * Fetches (or refreshes, if older than 24 h) every band's top tracks into the
 * SQLite cache and prints a per-band summary. `npm run warm`
 */
import { BANDS } from "../src/lib/bands";
import { DeezerTrackSource } from "../src/lib/deezer/client";
import { runMigrations } from "../src/lib/db/migrate";
import { databasePath, openDatabase } from "../src/lib/db/open";
import { loadAllBandTracks } from "../src/lib/tracks/cache";

async function main() {
  const db = openDatabase();
  runMigrations(db);
  const started = Date.now();
  const { tracksByBand, failed } = await loadAllBandTracks(db, new DeezerTrackSource(), BANDS);
  for (const band of BANDS) {
    const tracks = tracksByBand.get(band.id);
    const top = tracks?.[0];
    console.log(
      `${band.name.padEnd(28)} ${String(tracks?.length ?? "FAILED").padStart(6)} tracks` +
        (top ? `   top: ${top.title} (rank ${top.rank})` : ""),
    );
  }
  console.log(
    `\n${tracksByBand.size}/${BANDS.length} bands cached in ${databasePath()}` +
      ` (${failed.length} failed, ${Date.now() - started} ms)`,
  );
  db.$client.close();
  if (failed.length) process.exitCode = 1;
}

void main();
