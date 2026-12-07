/**
 * Fetches (or refreshes, if older than 24 h) every band's top tracks into the
 * database cache and prints a per-band summary. `npm run warm`
 */
import { BANDS } from "../src/lib/bands";
import { DeezerTrackSource } from "../src/lib/deezer/client";
import { connect } from "../src/lib/db/open";
import { loadAllBandTracks } from "../src/lib/tracks/cache";

async function main() {
  const connection = connect({ forMigrations: true });
  try {
    await connection.migrate();
    const started = Date.now();
    const { tracksByBand, failed } = await loadAllBandTracks(
      connection.db,
      new DeezerTrackSource(),
      BANDS,
    );
    for (const band of BANDS) {
      const tracks = tracksByBand.get(band.id);
      const top = tracks?.[0];
      console.log(
        `${band.name.padEnd(28)} ${String(tracks?.length ?? "FAILED").padStart(6)} tracks` +
          (top ? `   top: ${top.title} (rank ${top.rank})` : ""),
      );
    }
    console.log(
      `\n${tracksByBand.size}/${BANDS.length} bands cached (${connection.kind}; ` +
        `${failed.length} failed, ${Date.now() - started} ms)`,
    );
    if (failed.length) process.exitCode = 1;
  } finally {
    await connection.close();
  }
}

void main();
