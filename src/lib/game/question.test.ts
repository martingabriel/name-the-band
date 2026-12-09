import { describe, expect, it } from "vitest";
import { GENRE_BANDS } from "../bands";
import type { RoundOption } from "../db/schema";
import { normalizeTitle } from "../tracks/song-key";
import type { Band, CachedTrack } from "../tracks/types";
import { DIFFICULTY_SETTINGS, EDGE_MARGIN_MS, PREVIEW_MS, REVEAL_MS, TOTAL_ROUNDS } from "./config";
import {
  fameWeights,
  generateQuestion,
  NotEnoughTracksError,
  pickClipOffsetMs,
  usedTitlesOf,
  type Question,
} from "./question";
import { seededRng, type Rng } from "./random";

const BANDS = GENRE_BANDS.metalcore;

const track = (
  bandId: number,
  n: number,
  rank: number,
  title = `Song ${bandId}-${n}`,
): CachedTrack => ({
  id: bandId * 1000 + n,
  bandId,
  title,
  albumId: 1,
  albumTitle: "Album",
  coverUrl: null,
  rank,
});

/** Every seed band with 12 tracks spread over a wide popularity range. */
function realisticLibrary(rng: Rng) {
  const tracksByBand = new Map<number, CachedTrack[]>();
  for (const band of BANDS) {
    const top = 100_000 + Math.floor(rng() * 800_000);
    tracksByBand.set(
      band.id,
      Array.from({ length: 12 }, (_, i) => track(band.id, i, Math.floor(top / (i + 1)))),
    );
  }
  return tracksByBand;
}

/** Plays a whole game's worth of questions the way the server does. */
function simulateGame(seed: number, songsPerBand: number | null = null) {
  const rng = seededRng(seed);
  const tracksByBand = realisticLibrary(rng);
  const rounds: { options: RoundOption[]; question: Question }[] = [];
  for (let i = 0; i < TOTAL_ROUNDS; i++) {
    const question = generateQuestion({
      bands: BANDS,
      tracksByBand,
      usedTitles: usedTitlesOf(rounds),
      usedAnswerBandIds: new Set(rounds.map((r) => r.options[r.question.correctIndex]!.bandId)),
      songsPerBand,
      rng,
    });
    rounds.push({ options: question.options, question });
  }
  return Object.assign(rounds, { tracksByBand });
}

describe("generateQuestion", () => {
  it.each(Array.from({ length: 25 }, (_, i) => i + 1))(
    "game with seed %i: 5 options, 1 correct, distinct bands, no repeated song",
    (seed) => {
      const rounds = simulateGame(seed);
      expect(rounds).toHaveLength(TOTAL_ROUNDS);
      const seenSongs = new Set<string>();
      for (const { question } of rounds) {
        expect(question.options).toHaveLength(5);
        expect(question.correctIndex).toBeGreaterThanOrEqual(0);
        expect(question.correctIndex).toBeLessThan(5);
        const correct = question.options[question.correctIndex]!;
        expect(question.options.filter((o) => o.trackId === correct.trackId)).toHaveLength(1);
        expect(new Set(question.options.map((o) => o.bandId)).size).toBe(5);
        expect(new Set(question.options.map((o) => `${o.bandName} – ${o.title}`)).size).toBe(5);
        for (const o of question.options) {
          const key = normalizeTitle(o.title);
          expect(seenSongs.has(key), `song repeated in game: ${key}`).toBe(false);
          seenSongs.add(key);
        }
      }
    },
  );

  it.each(Array.from({ length: 10 }, (_, i) => i + 1))(
    "easy game with seed %i: every option is one of its band's 3 most popular songs",
    (seed) => {
      const rounds = simulateGame(seed, DIFFICULTY_SETTINGS.easy.songsPerBand);
      const seen = new Set<string>();
      for (const { question } of rounds) {
        expect(question.options).toHaveLength(5);
        expect(new Set(question.options.map((o) => o.bandId)).size).toBe(5);
        for (const o of question.options) {
          const top3 = [...rounds.tracksByBand.get(o.bandId)!]
            .sort((a, b) => b.rank - a.rank)
            .slice(0, 3)
            .map((t) => t.id);
          expect(top3).toContain(o.trackId);
          expect(seen.has(o.title)).toBe(false);
          seen.add(o.title);
        }
      }
    },
  );

  it("only uses bands from the metalcore seed list", () => {
    const allowed = new Set(BANDS.map((b) => b.id));
    for (const { options } of simulateGame(99)) {
      for (const o of options) expect(allowed.has(o.bandId)).toBe(true);
    }
  });

  it("picks a different answer band every round while others are left", () => {
    const rounds = simulateGame(7);
    const answerBands = rounds.map((r) => r.options[r.question.correctIndex]!.bandId);
    expect(new Set(answerBands).size).toBe(TOTAL_ROUNDS);
  });

  it("chooses wrong options with popularity similar to the answer", () => {
    // Ten "mainstream" bands (~800k) and ten "niche" bands (~5k).
    const bands: Band[] = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, name: `B${i + 1}` }));
    const tracksByBand = new Map(
      bands.map((b) => {
        const base = b.id <= 10 ? 800_000 : 5_000;
        return [b.id, [track(b.id, 1, base + b.id * 100), track(b.id, 2, base + b.id * 50)]];
      }),
    );
    for (let seed = 1; seed <= 30; seed++) {
      const q = generateQuestion({
        bands,
        tracksByBand,
        usedTitles: new Set(),
        usedAnswerBandIds: new Set(),
        rng: seededRng(seed),
      });
      const correct = q.options[q.correctIndex]!;
      const mainstream = correct.rank > 100_000;
      for (const o of q.options) expect(o.rank > 100_000).toBe(mainstream);
    }
  });

  it("never reuses a song in a game, even as another release or a cover by another band", () => {
    const bands: Band[] = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, name: `B${i + 1}` }));
    const tracksByBand = new Map(
      bands.map((b) => [
        b.id,
        [track(b.id, 1, 1000, "Doomed"), track(b.id, 2, 900, `Other ${b.id}`)],
      ]),
    );
    const used = new Set([normalizeTitle("Doomed (Live)")]);
    for (let seed = 1; seed <= 20; seed++) {
      const q = generateQuestion({
        bands,
        tracksByBand,
        usedTitles: used,
        usedAnswerBandIds: new Set(),
        rng: seededRng(seed),
      });
      expect(q.options.some((o) => o.title === "Doomed")).toBe(false);
    }
  });

  it("does not show two songs with the same title (covers) in one question", () => {
    const bands: Band[] = Array.from({ length: 7 }, (_, i) => ({ id: i + 1, name: `B${i + 1}` }));
    const tracksByBand = new Map(
      bands.map((b) => [b.id, [track(b.id, 1, 500, "Zombie"), track(b.id, 2, 400, `Own ${b.id}`)]]),
    );
    for (let seed = 1; seed <= 20; seed++) {
      const q = generateQuestion({
        bands,
        tracksByBand,
        usedTitles: new Set(),
        usedAnswerBandIds: new Set(),
        rng: seededRng(seed),
      });
      expect(q.options.filter((o) => o.title === "Zombie").length).toBeLessThanOrEqual(1);
    }
  });

  it("never picks an excluded track as the answer", () => {
    const bands: Band[] = Array.from({ length: 5 }, (_, i) => ({ id: i + 1, name: `B${i + 1}` }));
    const tracksByBand = new Map(bands.map((b) => [b.id, [track(b.id, 1, 100)]]));
    const excluded = new Set([1001, 2001, 3001, 4001]);
    for (let seed = 1; seed <= 10; seed++) {
      const q = generateQuestion({
        bands,
        tracksByBand,
        usedTitles: new Set(),
        usedAnswerBandIds: new Set(),
        excludedAnswerTrackIds: excluded,
        rng: seededRng(seed),
      });
      expect(q.options[q.correctIndex]!.trackId).toBe(5001);
    }
  });

  it("picks famous bands as the answer more often, small ones still sometimes", () => {
    const bands: Band[] = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, name: `B${i + 1}` }));
    const tracksByBand = new Map(bands.map((b) => [b.id, [track(b.id, 1, 100)]]));
    // Band 1 has 1,000,000 fans, the others 10,000: 100× the fans → 31.6× as likely.
    const fans = new Map(bands.map((b) => [b.id, b.id === 1 ? 1_000_000 : 10_000]));
    const bandWeights = fameWeights(bands, fans);
    const answers = new Map<number, number>();
    const rng = seededRng(3);
    for (let i = 0; i < 2000; i++) {
      const q = generateQuestion({
        bands,
        tracksByBand,
        usedTitles: new Set(),
        usedAnswerBandIds: new Set(),
        bandWeights,
        rng,
      });
      const id = q.options[q.correctIndex]!.bandId;
      answers.set(id, (answers.get(id) ?? 0) + 1);
    }
    // Expected share of band 1: 31.6 / (31.6 + 5) ≈ 86 %.
    expect(answers.get(1)! / 2000).toBeGreaterThan(0.8);
    expect(answers.get(1)! / 2000).toBeLessThan(0.92);
    for (let id = 2; id <= 6; id++) expect(answers.get(id) ?? 0).toBeGreaterThan(20);
  });

  it("weighs a band with unknown fans like the median band, and tiny bands as 1,000 fans", () => {
    const bands: Band[] = [1, 2, 3, 4].map((id) => ({ id, name: `B${id}` }));
    const weights = fameWeights(
      bands,
      new Map([
        [1, 10],
        [2, 160_000],
        [3, 1_000_000],
      ]),
    );
    expect(weights.get(1)).toBeCloseTo(1_000 ** 0.75);
    expect(weights.get(4)).toBeCloseTo(160_000 ** 0.75);
    expect(weights.get(3)! / weights.get(2)!).toBeCloseTo((1_000_000 / 160_000) ** 0.75);
  });

  it("fails clearly when fewer than five bands have unused songs", () => {
    const bands: Band[] = Array.from({ length: 4 }, (_, i) => ({ id: i + 1, name: `B${i + 1}` }));
    const tracksByBand = new Map(bands.map((b) => [b.id, [track(b.id, 1, 100)]]));
    expect(() =>
      generateQuestion({
        bands,
        tracksByBand,
        usedTitles: new Set(),
        usedAnswerBandIds: new Set(),
        rng: seededRng(1),
      }),
    ).toThrow(NotEnoughTracksError);
  });
});

describe("pickClipOffsetMs", () => {
  it.each(Object.entries(DIFFICULTY_SETTINGS))(
    "%s: clip stays inside the preview, away from the first and last 2 s",
    (_name, { clipMs }) => {
      const rng = seededRng(42);
      let min = Infinity;
      let max = -Infinity;
      for (let i = 0; i < 5_000; i++) {
        const offset = pickClipOffsetMs(clipMs, rng);
        min = Math.min(min, offset);
        max = Math.max(max, offset);
      }
      expect(min).toBeGreaterThanOrEqual(EDGE_MARGIN_MS);
      expect(max + clipMs).toBeLessThanOrEqual(PREVIEW_MS - EDGE_MARGIN_MS);
      // The 10 s that play after the clip still fit in the preview.
      expect(max + clipMs + REVEAL_MS).toBeLessThanOrEqual(PREVIEW_MS);
      // The whole allowed range is actually used.
      expect(min).toBeLessThan(EDGE_MARGIN_MS + 100);
      expect(max + clipMs).toBeGreaterThan(PREVIEW_MS - REVEAL_MS - 100);
    },
  );
});
