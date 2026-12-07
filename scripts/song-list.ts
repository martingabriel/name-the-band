/**
 * Writes a Markdown list of every band and song the game can use, from the
 * track cache and with the game's own filters. `npm run songs [-- out.md]`
 */
import fs from "node:fs";
import path from "node:path";
import { BANDS, REMOVED_BANDS, SONG_LIMITS, songPool } from "../src/lib/bands";
import { DeezerTrackSource } from "../src/lib/deezer/client";
import { connect } from "../src/lib/db/open";
import { bandTracks } from "../src/lib/db/schema";
import { CORRECT_POOL_SIZE, DIFFICULTY_SETTINGS, TOTAL_ROUNDS } from "../src/lib/game/config";
import { loadAllBandTracks } from "../src/lib/tracks/cache";
import { isInstrumental } from "../src/lib/tracks/instrumental";
import { cachedTracksSchema } from "../src/lib/tracks/types";

const OUT = path.resolve(process.argv[2] ?? "song-list.md");
const EASY = DIFFICULTY_SETTINGS.easy.songsPerBand ?? 3;

async function main() {
  const connection = connect({ forMigrations: true });
  let tracksByBand;
  let raw;
  try {
    await connection.migrate();
    ({ tracksByBand } = await loadAllBandTracks(connection.db, new DeezerTrackSource(), BANDS));
    // Raw rows still contain songs the read filter drops, to show what was left out.
    raw = new Map(
      (await connection.db.select().from(bandTracks)).map((r) => [
        r.bandId,
        cachedTracksSchema.safeParse(r.tracks).data ?? [],
      ]),
    );
  } finally {
    await connection.close();
  }

  const bands = BANDS.map((band) => ({
    band,
    tracks: songPool(band.id, tracksByBand.get(band.id) ?? []),
    available: (tracksByBand.get(band.id) ?? []).length,
    instrumental: (raw.get(band.id) ?? []).filter((t) => isInstrumental(t)),
  }));
  /** "5 of 48" for a band with a song limit, otherwise just the count. */
  const songCount = (b: (typeof bands)[number]) =>
    SONG_LIMITS.has(b.band.id) ? `${b.tracks.length} of ${b.available}` : String(b.tracks.length);
  const playable = bands.filter((b) => b.tracks.length > 0);
  const total = playable.reduce((n, b) => n + b.tracks.length, 0);
  const perGame = TOTAL_ROUNDS / playable.length;
  const neverIn = (games: number) => Math.round((1 - perGame) ** games * 100);

  const lines: string[] = [
    "# Songs in Name That Band",
    "",
    `Generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC from the game's track`,
    `cache (${connection.kind}): Deezer top tracks of each band, with the game's filters applied`,
    "(band is the main artist, has a preview, no remixes, no instrumentals, one release per song).",
    "",
    `- **${playable.length} bands** with songs, **${total} songs** in total.`,
    `- Removed on request: ${[...REMOVED_BANDS.values()].join(", ")}.`,
    ...bands
      .filter((b) => b.tracks.length === 0)
      .map(
        (b) =>
          `- **${b.band.name}** has no songs: Deezer credits its tracks to a different artist ID.`,
      ),
    "",
    "## How often you hear a band",
    "",
    `Every game picks its ${TOTAL_ROUNDS} answer bands at random from the ${playable.length} bands`,
    "(each band at most once per game, all bands equally likely; a band's number of songs doesn't",
    `matter). So a given band is an answer in about **${Math.round(perGame * 100)} %** of games.`,
    `The chance that a band has never been an answer after 5 games is about ${neverIn(5)} %,`,
    `after 10 games ${neverIn(10)} %, after 20 games ${neverIn(20)} %.`,
    "",
    "Wrong options are different: they come from bands whose closest song is about as popular as",
    "the answer, so bands with less popular songs show up as options mostly next to other less",
    "popular answers.",
    "",
    "## Legend",
    "",
    `- ★ used on **Easy** (the band's ${EASY} most popular songs; answers and options)`,
    `- • can be the **answer** on Medium and Hard (the band's ${CORRECT_POOL_SIZE} most popular songs)`,
    "- no mark: appears only as a **wrong option** on Medium and Hard",
    "- Popularity is Deezer's `rank`; higher is more popular.",
    `- "5 of 48": the band is limited to its 5 most popular songs (${SONG_LIMITS.size} bands have a limit).`,
    "",
    "## Overview",
    "",
    "| Band | Songs | Easy songs (top 3) |",
    "| ---- | ----: | ------------------ |",
    ...[...bands]
      .sort((a, b) => a.band.name.localeCompare(b.band.name))
      .map(
        (b) =>
          `| ${b.band.name} | ${songCount(b)} | ${
            b.tracks
              .slice(0, EASY)
              .map((t) => t.title.replace(/\|/g, "\\|"))
              .join(" · ") || "–"
          } |`,
      ),
    "",
    "## Songs by band",
    "",
  ];

  for (const entry of [...bands].sort((a, b) => a.band.name.localeCompare(b.band.name))) {
    const { band, tracks, instrumental } = entry;
    lines.push(`### ${band.name} (${songCount(entry)})`, "");
    if (tracks.length === 0) lines.push("No songs.", "");
    tracks.forEach((t, i) => {
      const mark = i < EASY ? "★" : i < CORRECT_POOL_SIZE ? "•" : "  ";
      lines.push(
        `${i + 1}. ${mark} ${t.title} — _${t.albumTitle}_ (${t.rank.toLocaleString("en")})`,
      );
    });
    if (instrumental.length > 0) {
      lines.push("", `Left out as instrumental: ${instrumental.map((t) => t.title).join(", ")}.`);
    }
    lines.push("");
  }

  fs.writeFileSync(OUT, lines.join("\n"));
  console.log(`${playable.length} bands, ${total} songs → ${OUT}`);
}

void main();
