/**
 * Writes a Markdown list of every band and song the game can use, from the
 * track cache and with the game's own filters. `npm run songs [-- out.md]`
 */
import fs from "node:fs";
import path from "node:path";
import {
  BANDS,
  GENRE_BANDS,
  REMOVED_BANDS,
  SONG_LIMITS,
  SONG_PICKS,
  songPool,
} from "../src/lib/bands";
import { DeezerTrackSource } from "../src/lib/deezer/client";
import { connect } from "../src/lib/db/open";
import { bandTracks } from "../src/lib/db/schema";
import {
  CORRECT_POOL_SIZE,
  DIFFICULTY_SETTINGS,
  FAME_TIER_MIN_FANS,
  GENRE_LABELS,
  GENRES,
  TOTAL_ROUNDS,
} from "../src/lib/game/config";
import { loadAllBandTracks } from "../src/lib/tracks/cache";
import { isInstrumental } from "../src/lib/tracks/instrumental";
import { normalizeTitle } from "../src/lib/tracks/song-key";
import {
  answerMix,
  pickAnswerBand,
  remainingAnswers,
  type AnswerMix,
} from "../src/lib/game/answer-mix";
import { seededRng } from "../src/lib/game/random";
import { cachedTracksSchema, type Band } from "../src/lib/tracks/types";

const OUT = path.resolve(process.argv[2] ?? "song-list.md");
const EASY = DIFFICULTY_SETTINGS.easy.songsPerBand ?? 3;

/** Share of games in which each band is an answer, from simulated games. */
function simulateAnswers(bands: Band[], mix: AnswerMix, games = 5000) {
  const rng = seededRng(1);
  const counts = new Map<number, number>();
  for (let g = 0; g < games; g++) {
    const answers: number[] = [];
    for (let r = 0; r < TOTAL_ROUNDS; r++) {
      const left = bands.filter((b) => !answers.includes(b.id));
      if (left.length === 0) break;
      const band = pickAnswerBand(rng, left, { mix, remaining: remainingAnswers(mix, answers) });
      answers.push(band.id);
      counts.set(band.id, (counts.get(band.id) ?? 0) + 1);
    }
  }
  return new Map([...counts].map(([id, n]) => [id, n / games]));
}

async function main() {
  const connection = connect({ forMigrations: true });
  let tracksByBand;
  let fansByBand;
  let raw;
  try {
    await connection.migrate();
    ({ tracksByBand, fansByBand } = await loadAllBandTracks(
      connection.db,
      new DeezerTrackSource(),
      BANDS,
    ));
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

  const lines: string[] = [
    "# Songs in Name That Band",
    "",
    `Generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC from the game's track`,
    `cache (${connection.kind}): Deezer top tracks of each band (or the albums a genre allows),`,
    "with the game's filters applied (band is the main artist, has a preview, no remixes, no",
    "instrumentals, one release per song).",
    "",
    "## Legend",
    "",
    `- ★ used on **Easy** (the band's ${EASY} most popular songs; answers and options)`,
    `- • can be the **answer** on Medium and Hard (the band's ${CORRECT_POOL_SIZE} most popular songs)`,
    "- no mark: appears only as a **wrong option** on Medium and Hard",
    "- Popularity is Deezer's `rank`; higher is more popular.",
    `- "5 of 48": the band is limited to its 5 most popular songs (${SONG_LIMITS.size} bands have a limit),`,
    `  or to picked songs (${[...SONG_PICKS.values()].map((p) => p.name).join(", ")}).`,
    "- Albums: the band's songs come only from these albums in this genre.",
    "",
    "Bands are grouped by Deezer fans: **big** from " +
      FAME_TIER_MIN_FANS.big.toLocaleString("en") +
      ", **mid** from " +
      FAME_TIER_MIN_FANS.mid.toLocaleString("en") +
      ", **small** below. Every game has a set number of",
    "answers from each group (normally 5 big, 3 mid, 2 small), each band at most once; within a",
    'group every band is equally likely. "Answer" is the share of games in which a band is the',
    "answer (simulated). Wrong options come from bands whose closest song is about as popular as",
    "the answer.",
    "",
  ];
  const summary: string[] = [];

  for (const genre of GENRES) {
    const bands = GENRE_BANDS[genre].map((band) => {
      const all = tracksByBand.get(band.id) ?? [];
      const inAlbums = band.albums ? all.filter((t) => band.albums!.includes(t.albumId)) : all;
      return {
        band,
        tracks: songPool(band, all),
        // Songs before the limit: one release per song.
        available: new Set(inAlbums.map((t) => normalizeTitle(t.title))).size,
        instrumental: (raw.get(band.id) ?? []).filter(
          (t) => isInstrumental(t) && (!band.albums || band.albums.includes(t.albumId)),
        ),
      };
    });
    /** "5 of 48" for a band with a song limit or picks, otherwise just the count. */
    const songCount = (b: (typeof bands)[number]) =>
      SONG_LIMITS.has(b.band.id) || SONG_PICKS.has(b.band.id)
        ? `${b.tracks.length} of ${b.available}`
        : String(b.tracks.length);
    const albumsOf = (b: (typeof bands)[number]) =>
      b.band.albums ? [...new Set(b.tracks.map((t) => t.albumTitle))].sort().join(", ") || "–" : "";
    const playable = bands.filter((b) => b.tracks.length > 0);
    const total = playable.reduce((n, b) => n + b.tracks.length, 0);
    const label = GENRE_LABELS[genre];
    const mix = answerMix(
      playable.map((b) => b.band),
      fansByBand,
    );
    const answerShare = simulateAnswers(
      playable.map((b) => b.band),
      mix,
    );
    const groupOf = (b: (typeof bands)[number]) => mix.tierOf.get(b.band.id) ?? "–";
    const percent = (b: (typeof bands)[number]) =>
      `${Math.round((answerShare.get(b.band.id) ?? 0) * 100)} %`;
    const fansOf = (b: (typeof bands)[number]) =>
      fansByBand.get(b.band.id)?.toLocaleString("en") ?? "–";
    summary.push(`${label}: ${playable.length} bands, ${total} songs`);

    lines.push(
      `# ${label}`,
      "",
      `- **${playable.length} bands** with songs, **${total} songs** in total.`,
      `- Answers per game: ${mix.perGame.big} big, ${mix.perGame.mid} mid, ${mix.perGame.small} small.`,
      ...(genre === "metalcore"
        ? [`- Removed on request: ${[...REMOVED_BANDS.values()].join(", ")}.`]
        : []),
      ...bands
        .filter((b) => b.tracks.length === 0)
        .map(
          (b) => `- **${b.band.name}** has no songs (Deezer credits them to another artist ID).`,
        ),
      "",
      "| Band | Group | Fans | Answer | Songs | Easy songs (top 3) |",
      "| ---- | ----- | ---: | -----: | ----: | ------------------ |",
      ...[...bands]
        .sort(
          (a, b) =>
            (answerShare.get(b.band.id) ?? 0) - (answerShare.get(a.band.id) ?? 0) ||
            a.band.name.localeCompare(b.band.name),
        )
        .map(
          (b) =>
            `| ${b.band.name} | ${groupOf(b)} | ${fansOf(b)} | ${percent(b)} | ${songCount(b)} | ${
              b.tracks
                .slice(0, EASY)
                .map((t) => t.title.replace(/\|/g, "\\|"))
                .join(" · ") || "–"
            } |`,
        ),
      "",
    );

    for (const entry of [...bands].sort((a, b) => a.band.name.localeCompare(b.band.name))) {
      const { band, tracks, instrumental } = entry;
      lines.push(`### ${band.name} (${songCount(entry)})`, "");
      if (band.albums) lines.push(`Albums: ${albumsOf(entry)}`, "");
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
  }

  fs.writeFileSync(OUT, lines.join("\n"));
  console.log(`${summary.join("; ")} → ${OUT}`);
}

void main();
