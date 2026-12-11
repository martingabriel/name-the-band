import { describe, expect, it } from "vitest";
import { GENRE_BANDS } from "../bands";
import type { RoundOption } from "../db/schema";
import { normalizeTitle } from "../tracks/song-key";
import type { Band, CachedTrack } from "../tracks/types";
import { DIFFICULTY_SETTINGS, EDGE_MARGIN_MS, PREVIEW_MS, REVEAL_MS, TOTAL_ROUNDS } from "./config";
import { answerMix, fameTier, remainingAnswers } from "./answer-mix";
import {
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

  describe("answer mix", () => {
    /** `big` bands with 1M fans, `mid` with 200k, `small` with 20k; 10 songs each (enough that wrong options never use up a band). */
    function library(big: number, mid: number, small: number) {
      const bands: Band[] = [];
      const fans = new Map<number, number>();
      for (const [count, n] of [
        [big, 1_000_000],
        [mid, 200_000],
        [small, 20_000],
      ] as const) {
        for (let i = 0; i < count; i++) {
          const id = bands.length + 1;
          bands.push({ id, name: `B${id}` });
          fans.set(id, n);
        }
      }
      const tracksByBand = new Map(
        bands.map((b) => [
          b.id,
          Array.from({ length: 10 }, (_, i) => track(b.id, i + 1, 50_000 * (i + 1))),
        ]),
      );
      return { bands, fans, tracksByBand };
    }

    /** Answers per game from each group, over many simulated games. */
    function playGames(lib: ReturnType<typeof library>, games: number) {
      const mix = answerMix(lib.bands, lib.fans);
      const perGame: Record<string, number>[] = [];
      const rng = seededRng(11);
      for (let g = 0; g < games; g++) {
        const rounds: { options: RoundOption[]; question: Question }[] = [];
        const answerIds: number[] = [];
        for (let i = 0; i < TOTAL_ROUNDS; i++) {
          const question = generateQuestion({
            bands: lib.bands,
            tracksByBand: lib.tracksByBand,
            usedTitles: usedTitlesOf(rounds),
            usedAnswerBandIds: new Set(answerIds),
            answerMix: { mix, remaining: remainingAnswers(mix, answerIds) },
            rng,
          });
          rounds.push({ options: question.options, question });
          answerIds.push(question.options[question.correctIndex]!.bandId);
        }
        const counts: Record<string, number> = { big: 0, mid: 0, small: 0 };
        for (const id of answerIds) counts[mix.tierOf.get(id)!]!++;
        perGame.push(counts);
      }
      return { mix, perGame };
    }

    it("groups bands by Deezer fans: big from 500k, mid-size from 100k", () => {
      expect(fameTier(2_000_000)).toBe("big");
      expect(fameTier(500_000)).toBe("big");
      expect(fameTier(499_999)).toBe("mid");
      expect(fameTier(100_000)).toBe("mid");
      expect(fameTier(99_999)).toBe("small");
      expect(fameTier(undefined)).toBe("mid");
    });

    it("plays 5 big, 3 mid-size and 2 small bands in every game", () => {
      const { mix, perGame } = playGames(library(12, 10, 30), 30);
      expect(mix.perGame).toEqual({ big: 5, mid: 3, small: 2 });
      for (const counts of perGame) expect(counts).toEqual({ big: 5, mid: 3, small: 2 });
    });

    it("moves answers to smaller bands when a group has too few bands (emo: 5 big)", () => {
      // 60 % of 5 big bands: 3 answers; the other 2 go to the mid-size bands.
      expect(answerMix(library(5, 9, 36).bands, library(5, 9, 36).fans).perGame).toEqual({
        big: 3,
        mid: 5,
        small: 2,
      });
      const { perGame } = playGames(library(5, 9, 36), 10);
      for (const counts of perGame) expect(counts).toEqual({ big: 3, mid: 5, small: 2 });
      // Too few bands overall: still 10 answers.
      const tiny = library(2, 2, 6);
      const total = Object.values(answerMix(tiny.bands, tiny.fans).perGame).reduce((a, b) => a + b);
      expect(total).toBe(TOTAL_ROUNDS);
    });

    it("puts an overridden band in its set group, whatever its fans", () => {
      const lib = library(2, 2, 6);
      // Band 1 has 1M fans, band 10 has 20k.
      const overrides = new Map([
        [1, { tier: "small" as const }],
        [10, { tier: "big" as const }],
      ]);
      const mix = answerMix(lib.bands, lib.fans, overrides);
      expect(mix.tierOf.get(1)).toBe("small");
      expect(mix.tierOf.get(10)).toBe("big");
      expect(mix.tierOf.get(2)).toBe("big");
    });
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
