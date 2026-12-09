import type { RoundOption } from "../db/schema";
import { normalizeTitle } from "../tracks/song-key";
import type { Band, CachedTrack } from "../tracks/types";
import {
  CORRECT_POOL_SIZE,
  DISTRACTOR_CANDIDATES,
  EDGE_MARGIN_MS,
  FAME_EXPONENT,
  LATEST_CLIP_END_MS,
  MIN_FANS_FOR_WEIGHT,
  OPTIONS_PER_ROUND,
} from "./config";
import { pick, pickWeighted, randomInt, shuffle, type Rng } from "./random";

export class NotEnoughTracksError extends Error {
  constructor() {
    super("Not enough bands with unused tracks to build a question.");
    this.name = "NotEnoughTracksError";
  }
}

export interface QuestionInput {
  bands: readonly Band[];
  tracksByBand: ReadonlyMap<number, readonly CachedTrack[]>;
  /**
   * Normalized titles of every song already used in this game (as answer or
   * option). Compared across bands, so a cover of an earlier song is not reused.
   */
  usedTitles: ReadonlySet<string>;
  /** Bands that were already the correct answer in this game; avoided while others remain. */
  usedAnswerBandIds: ReadonlySet<number>;
  /** Tracks that must not be the answer (e.g. their preview could not be loaded). */
  excludedAnswerTrackIds?: ReadonlySet<number>;
  /** Use only each band's N most popular songs (Easy), for answers and wrong options. */
  songsPerBand?: number | null;
  /** How likely each band is to be the answer (see fameWeights); missing: all equal. */
  bandWeights?: ReadonlyMap<number, number>;
  rng: Rng;
}

/**
 * Answer weights from Deezer fan counts: (fans) ^ FAME_EXPONENT, so famous bands
 * are likelier answers. A band whose fans are unknown counts as the median band.
 */
export function fameWeights(
  bands: readonly Band[],
  fansByBand: ReadonlyMap<number, number>,
): Map<number, number> {
  const known = bands
    .map((b) => fansByBand.get(b.id))
    .filter((f): f is number => f !== undefined)
    .sort((a, b) => a - b);
  const median = known[Math.floor(known.length / 2)] ?? MIN_FANS_FOR_WEIGHT;
  return new Map(
    bands.map((b) => [
      b.id,
      Math.max(fansByBand.get(b.id) ?? median, MIN_FANS_FOR_WEIGHT) ** FAME_EXPONENT,
    ]),
  );
}

export interface Question {
  options: RoundOption[];
  correctIndex: number;
}

const popularity = (rank: number) => Math.log1p(Math.max(0, rank));

function toOption(band: Band, track: CachedTrack): RoundOption {
  return {
    trackId: track.id,
    bandId: band.id,
    bandName: band.name,
    title: track.title,
    albumTitle: track.albumTitle,
    coverUrl: track.coverUrl,
    rank: track.rank,
  };
}

/**
 * Builds one question: a popular song of a random band (famous bands likelier,
 * see bandWeights) plus four songs by four other bands whose popularity (Deezer
 * rank) is closest to it, so no option can be ruled out at a glance. Five
 * different bands; no song used earlier in the game.
 */
export function generateQuestion(input: QuestionInput): Question {
  const { bands, tracksByBand, usedTitles, usedAnswerBandIds, rng } = input;
  const excluded = input.excludedAnswerTrackIds ?? new Set<number>();

  const unused = new Map<number, CachedTrack[]>();
  for (const band of bands) {
    // The pool is fixed first (e.g. a band's top 3), then songs used earlier are removed,
    // so a used hit is not replaced by the band's fourth most popular song.
    const pool = [...(tracksByBand.get(band.id) ?? [])].sort((a, b) => b.rank - a.rank);
    const tracks = (input.songsPerBand ? pool.slice(0, input.songsPerBand) : pool).filter(
      (t) => !usedTitles.has(normalizeTitle(t.title)),
    );
    if (tracks.length > 0) unused.set(band.id, tracks);
  }
  const available = bands.filter((b) => unused.has(b.id));
  if (available.length < OPTIONS_PER_ROUND) throw new NotEnoughTracksError();

  const answerPool = (band: Band) =>
    [...unused.get(band.id)!]
      .filter((t) => !excluded.has(t.id))
      .sort((a, b) => b.rank - a.rank)
      .slice(0, CORRECT_POOL_SIZE);
  const answerBands = available.filter((b) => answerPool(b).length > 0);
  const freshAnswerBands = answerBands.filter((b) => !usedAnswerBandIds.has(b.id));
  const answerBandChoices = freshAnswerBands.length > 0 ? freshAnswerBands : answerBands;
  if (answerBandChoices.length === 0) throw new NotEnoughTracksError();

  const weights = input.bandWeights;
  const answerBand = weights
    ? pickWeighted(rng, answerBandChoices, (b) => weights.get(b.id) ?? 0)
    : pick(rng, answerBandChoices);
  const answer = pick(rng, answerPool(answerBand));
  const target = popularity(answer.rank);
  const answerTitle = normalizeTitle(answer.title);

  // Each other band offers its track closest in popularity to the answer. Titles
  // already in the question (e.g. a cover of the same song) are skipped, so every
  // label is clearly different.
  const takenTitles = new Set([answerTitle]);
  const closestTrack = (band: Band) =>
    unused
      .get(band.id)!
      .filter((t) => !takenTitles.has(normalizeTitle(t.title)))
      .map((track) => ({ track, distance: Math.abs(popularity(track.rank) - target) }))
      .sort((a, b) => a.distance - b.distance)[0] ?? null;

  const ranked = available
    .filter((b) => b.id !== answerBand.id)
    .map((band) => ({ band, closest: closestTrack(band) }))
    .filter((c) => c.closest !== null)
    .sort((a, b) => a.closest!.distance - b.closest!.distance)
    .map((c) => c.band);

  // A random four of the nearest bands; the next-closest ones only as a fallback.
  const order = [
    ...shuffle(rng, ranked.slice(0, DISTRACTOR_CANDIDATES)),
    ...ranked.slice(DISTRACTOR_CANDIDATES),
  ];
  const distractors: RoundOption[] = [];
  for (const band of order) {
    if (distractors.length === OPTIONS_PER_ROUND - 1) break;
    const closest = closestTrack(band);
    if (!closest) continue;
    takenTitles.add(normalizeTitle(closest.track.title));
    distractors.push(toOption(band, closest.track));
  }
  if (distractors.length < OPTIONS_PER_ROUND - 1) throw new NotEnoughTracksError();

  const correct = toOption(answerBand, answer);
  const options = shuffle(rng, [correct, ...distractors]);
  return { options, correctIndex: options.indexOf(correct) };
}

/**
 * Random clip start inside the 30 s preview: never in its first 2 s, and early
 * enough that the 10 s reveal after the clip still fits (so never in the last 2 s).
 */
export function pickClipOffsetMs(clipMs: number, rng: Rng): number {
  const latest = LATEST_CLIP_END_MS - clipMs;
  if (latest < EDGE_MARGIN_MS) throw new Error(`Clip of ${clipMs} ms does not fit the preview`);
  // Whole 10 ms steps keep the stored value readable.
  return randomInt(rng, EDGE_MARGIN_MS / 10, Math.floor(latest / 10)) * 10;
}

/** Normalized titles of every song (answer and wrong options) a set of rounds has used. */
export function usedTitlesOf(rounds: readonly { options: readonly RoundOption[] }[]) {
  return new Set(rounds.flatMap((r) => r.options.map((o) => normalizeTitle(o.title))));
}
