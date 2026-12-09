import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrackSource } from "../deezer/client";
import { DeezerError } from "../deezer/http";
import type { AppDatabase, Connection } from "../db/open";
import { games, rounds } from "../db/schema";
import { createTestDb, resetTestDb } from "../db/test-db";
import { normalizeTitle } from "../tracks/song-key";
import type { CachedTrack } from "../tracks/types";
import { BANDS, GENRE_BANDS, SONG_LIMITS, songPool } from "../bands";
import { DIFFICULTY_SETTINGS, EDGE_MARGIN_MS, PREVIEW_MS } from "./config";
import { seededRng } from "./random";
import {
  answerRound,
  bestScores,
  createGame,
  GameError,
  getGame,
  getQuestion,
  resolveAudio,
  startRound,
  type GameDeps,
} from "./service";

const PLAYER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const NOW = 1_800_000_000_000;

function fakeSource(noPreview = new Set<number>()) {
  let issued = 0;
  const trackPreview = vi.fn(async (trackId: number) => {
    if (noPreview.has(trackId)) throw new DeezerError("no preview", false, 800);
    issued++;
    return {
      url: `https://cdnt-preview.dzcdn.net/${trackId}.mp3?hdnea=exp=${NOW / 1000 + 900}~n=${issued}`,
      expiresAt: new Date(NOW + 900_000),
    };
  });
  const source: TrackSource = {
    artistTopTracks: async (bandId: number) =>
      Array.from({ length: 15 }, (_, i): CachedTrack => ({
        id: bandId * 100 + i,
        bandId,
        title: `Song ${bandId}-${i}`,
        albumId: bandId,
        albumTitle: `Album ${bandId}`,
        coverUrl: `https://cdn-images.dzcdn.net/images/cover/${bandId}/500x500.jpg`,
        rank: 900_000 - ((bandId * 7919 + i * 1000) % 800_000),
      })),
    // Album tracks are "Era <album>-<n>", so a test can tell them from top tracks.
    albumTracks: async (bandId: number, albumId: number) =>
      Array.from({ length: 4 }, (_, i): CachedTrack => ({
        id: albumId * 100 + i,
        bandId,
        title: `Era ${albumId}-${i}`,
        albumId,
        albumTitle: `Era album ${albumId}`,
        coverUrl: null,
        rank: 500_000 - ((albumId + i * 1000) % 400_000),
      })),
    artistFans: async (bandId: number) => (bandId % 97) * 10_000,
    trackPreview,
  };
  return { source, trackPreview };
}

const errorCode = async (p: Promise<unknown> | (() => unknown)) => {
  try {
    await (typeof p === "function" ? p() : p);
  } catch (error) {
    if (error instanceof GameError) return error.code;
    throw error;
  }
  return "no error";
};

describe("game service", () => {
  let connection: Connection;
  let db: AppDatabase;
  let deps: GameDeps;
  let source: ReturnType<typeof fakeSource>;

  beforeAll(async () => {
    connection = await createTestDb();
    db = connection.db;
  });
  afterAll(() => connection.close());
  beforeEach(async () => {
    await resetTestDb(db);
    source = fakeSource();
    deps = { db, source: source.source, rng: seededRng(5), now: () => NOW };
  });

  const allRounds = () => db.select().from(rounds);
  const firstRound = async () => (await allRounds())[0]!;
  const answerFor = async (gameId: string, round: number) => {
    const [r] = await db
      .select()
      .from(rounds)
      .where(and(eq(rounds.gameId, gameId), eq(rounds.number, round)));
    return r!.correctIndex;
  };
  const answer = (gameId: string, round: number, optionIndex: number, playerId = PLAYER) =>
    answerRound(db, { gameId, playerId, round, optionIndex });

  it("creates a game with the chosen difficulty and a first question", async () => {
    const { game, question } = await createGame(deps, {
      playerId: PLAYER,
      genre: "metalcore",
      difficulty: "hard",
    });
    expect(game).toMatchObject({
      difficulty: "hard",
      clipMs: 1000,
      maxReplays: 1,
      totalRounds: 10,
    });
    expect(game.nextRound).toBe(1);
    expect(question.round).toBe(1);
    expect(question.options).toHaveLength(5);
    expect(question.clipMs).toBe(1000);
    expect(question.clipOffsetMs).toBeGreaterThanOrEqual(EDGE_MARGIN_MS);
    expect(question.clipOffsetMs + question.clipMs).toBeLessThanOrEqual(
      PREVIEW_MS - EDGE_MARGIN_MS,
    );
  });

  it("never sends the answer, track or preview URL with a question", async () => {
    const { question } = await createGame(deps, {
      playerId: PLAYER,
      genre: "metalcore",
      difficulty: "easy",
    });
    const json = JSON.stringify(question);
    const stored = await firstRound();
    expect(json).not.toContain(String(stored.trackId));
    expect(json).not.toContain("dzcdn");
    expect(json).not.toMatch(/correct|cover|album|rank|track/i);
    expect(question.audioUrl).toBe(`/api/audio/${stored.audioToken}`);
    expect(Object.keys(question.options[0]!).sort()).toEqual(["bandName", "index", "title"]);
  });

  it("only reveals the next round after the current one is answered", async () => {
    const { game } = await createGame(deps, {
      playerId: PLAYER,
      genre: "metalcore",
      difficulty: "easy",
    });
    expect(
      await errorCode(getQuestion(deps, { gameId: game.id, playerId: PLAYER, number: 2 })),
    ).toBe("round_not_available");
    await answer(game.id, 1, 0);
    const q2 = await getQuestion(deps, { gameId: game.id, playerId: PLAYER, number: 2 });
    expect(q2.round).toBe(2);
    expect(
      await errorCode(getQuestion(deps, { gameId: game.id, playerId: PLAYER, number: 3 })),
    ).toBe("round_not_available");
  });

  it("plays a full game: score, streaks, no repeated song, results", async () => {
    const { game } = await createGame(deps, {
      playerId: PLAYER,
      genre: "metalcore",
      difficulty: "medium",
    });
    // Correct, correct, wrong, then correct ×7 → score 9, best streak 7.
    const plan = [true, true, false, true, true, true, true, true, true, true];
    for (let n = 1; n <= 10; n++) {
      if (n > 1) await getQuestion(deps, { gameId: game.id, playerId: PLAYER, number: n });
      const correctIndex = await answerFor(game.id, n);
      const optionIndex = plan[n - 1] ? correctIndex : (correctIndex + 1) % 5;
      const view = await answer(game.id, n, optionIndex);
      expect(view.result.correct).toBe(plan[n - 1]);
      expect(view.result.correctIndex).toBe(correctIndex);
      expect(view.result.answer.coverUrl).toContain("500x500");
      expect(view.finished).toBe(n === 10);
    }
    const final = await getGame(db, game.id, PLAYER);
    expect(final).toMatchObject({ score: 9, bestStreak: 7, finished: true, nextRound: null });
    expect(final.results).toHaveLength(10);

    const all = await allRounds();
    const songs = all.flatMap((r) => r.options.map((o) => normalizeTitle(o.title)));
    expect(new Set(songs).size).toBe(songs.length);
    expect(source.trackPreview).toHaveBeenCalledTimes(10);

    expect(
      await errorCode(getQuestion(deps, { gameId: game.id, playerId: PLAYER, number: 11 })),
    ).toBe("not_found");
  });

  it("ignores a second answer to the same round", async () => {
    const { game } = await createGame(deps, {
      playerId: PLAYER,
      genre: "metalcore",
      difficulty: "easy",
    });
    const correctIndex = await answerFor(game.id, 1);
    const first = await answer(game.id, 1, correctIndex);
    const second = await answer(game.id, 1, (correctIndex + 1) % 5);
    expect(second).toEqual(first);
    expect((await getGame(db, game.id, PLAYER)).score).toBe(1);
  });

  it("counts an answer once when two arrive at the same time", async () => {
    const { game } = await createGame(deps, {
      playerId: PLAYER,
      genre: "metalcore",
      difficulty: "easy",
    });
    const correctIndex = await answerFor(game.id, 1);
    // A double tap, or two server instances: one right answer and one wrong.
    const [a, b] = await Promise.all([
      answer(game.id, 1, correctIndex),
      answer(game.id, 1, (correctIndex + 1) % 5),
    ]);
    expect(b).toEqual(a);
    const after = await getGame(db, game.id, PLAYER);
    expect(after.score).toBe(a.result.correct ? 1 : 0);
    expect(after.results).toHaveLength(1);
  });

  it("hides games from other players", async () => {
    const { game, question } = await createGame(deps, {
      playerId: PLAYER,
      genre: "metalcore",
      difficulty: "easy",
    });
    expect(await errorCode(() => getGame(db, game.id, OTHER))).toBe("not_found");
    expect(await errorCode(() => answer(game.id, 1, 0, OTHER))).toBe("not_found");
    const token = question.audioUrl.split("/").pop()!;
    expect(await errorCode(resolveAudio(deps, { token, playerId: OTHER }))).toBe("not_found");
  });

  it("tries another song when Deezer has no preview for the chosen one", async () => {
    // The first two songs the service picks turn out to have no preview.
    const failed: number[] = [];
    const base = fakeSource();
    const flaky: TrackSource = {
      ...base.source,
      trackPreview: async (trackId) => {
        if (failed.length < 2) {
          failed.push(trackId);
          throw new DeezerError("no preview", false, 800);
        }
        return base.source.trackPreview(trackId);
      },
    };
    const { question } = await createGame(
      { ...deps, source: flaky },
      { playerId: PLAYER, genre: "metalcore", difficulty: "easy" },
    );
    const stored = await firstRound();
    expect(failed).toHaveLength(2);
    expect(failed).not.toContain(stored.trackId);
    expect(question.options).toHaveLength(5);
  });

  it("gives up with a clear error when Deezer is down", async () => {
    const down: TrackSource = {
      ...source.source,
      trackPreview: async () => {
        throw new DeezerError("HTTP 503", true);
      },
    };
    expect(
      await errorCode(
        createGame(
          { ...deps, source: down },
          { playerId: PLAYER, genre: "metalcore", difficulty: "easy" },
        ),
      ),
    ).toBe("source_unavailable");
    // The half-created game is removed again.
    expect(await db.select().from(games)).toHaveLength(0);
  });

  it("refreshes a preview URL that is about to expire", async () => {
    const { question } = await createGame(deps, {
      playerId: PLAYER,
      genre: "metalcore",
      difficulty: "easy",
    });
    const token = question.audioUrl.split("/").pop()!;
    const fresh = await resolveAudio(deps, { token, playerId: PLAYER });
    expect(source.trackPreview).toHaveBeenCalledTimes(1);
    const later = { ...deps, now: () => NOW + 14 * 60_000 };
    const refreshed = await resolveAudio(later, { token, playerId: PLAYER });
    expect(source.trackPreview).toHaveBeenCalledTimes(2);
    expect(refreshed).not.toBe(fresh);
  });

  it("lists a player's best finished games per difficulty", async () => {
    for (const target of [3, 8, 5]) {
      const { game } = await createGame(deps, {
        playerId: PLAYER,
        genre: "metalcore",
        difficulty: "hard",
      });
      for (let n = 1; n <= 10; n++) {
        if (n > 1) await getQuestion(deps, { gameId: game.id, playerId: PLAYER, number: n });
        const ci = await answerFor(game.id, n);
        await answer(game.id, n, n <= target ? ci : (ci + 1) % 5);
      }
    }
    await createGame(deps, { playerId: PLAYER, genre: "metalcore", difficulty: "hard" }); // unfinished: not listed
    const scores = await bestScores(db, PLAYER, "metalcore", "hard");
    expect(scores.entries.map((e) => e.score)).toEqual([8, 5, 3]);
    expect(scores.gamesPlayed).toBe(3);
    expect(scores.averageScore).toBeCloseTo(16 / 3);
    expect((await bestScores(db, PLAYER, "metalcore", "easy")).entries).toEqual([]);
    expect((await bestScores(db, OTHER, "metalcore", "hard")).entries).toEqual([]);
  }, 30_000);

  it("uses only a limited band's N most popular songs", async () => {
    const topN = new Map<number, Set<number>>();
    for (const [bandId, { songs }] of SONG_LIMITS) {
      // What the cache holds for the band: top tracks plus the albums any genre uses.
      const albums = BANDS.find((b) => b.id === bandId)?.albums ?? [];
      const tracks = [
        ...(await source.source.artistTopTracks(bandId)),
        ...(await Promise.all(albums.map((a) => source.source.albumTracks(bandId, a)))).flat(),
      ];
      topN.set(bandId, new Set(songPool({ id: bandId, name: "" }, tracks).map((t) => t.id)));
      expect(topN.get(bandId)!.size).toBe(Math.min(songs, tracks.length));
    }
    let checked = 0;
    for (let g = 0; g < 20; g++) {
      const { game } = await createGame(deps, {
        playerId: PLAYER,
        genre: "metalcore",
        difficulty: "hard",
      });
      for (let n = 1; n <= 10; n++) {
        if (n > 1) await getQuestion(deps, { gameId: game.id, playerId: PLAYER, number: n });
        await answer(game.id, n, 0);
      }
    }
    for (const round of await allRounds()) {
      for (const option of round.options) {
        const allowed = topN.get(option.bandId);
        if (!allowed) continue;
        expect(allowed.has(option.trackId), `${option.bandName} – ${option.title}`).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  }, 120_000);

  it("uses only the bands of the game's genre, and a band's chosen albums", async () => {
    const playAll = async (genre: "pop-punk" | "nu-metal") => {
      const { game } = await createGame(deps, { playerId: PLAYER, genre, difficulty: "medium" });
      expect(game.genre).toBe(genre);
      for (let n = 1; n <= 10; n++) {
        if (n > 1) await getQuestion(deps, { gameId: game.id, playerId: PLAYER, number: n });
        await answer(game.id, n, 0);
      }
      return (await allRounds()).filter((r) => r.gameId === game.id);
    };
    const popPunk = new Set(GENRE_BANDS["pop-punk"].map((b) => b.id));
    for (const round of await playAll("pop-punk")) {
      for (const option of round.options) {
        expect(popPunk.has(option.bandId), option.bandName).toBe(true);
        // mgk plays only songs from its listed album.
        if (option.bandName === "mgk") expect(option.title).toMatch(/^Era /);
      }
    }
    const nuMetal = new Set(GENRE_BANDS["nu-metal"].map((b) => b.id));
    for (const round of await playAll("nu-metal")) {
      for (const option of round.options) {
        expect(nuMetal.has(option.bandId), option.bandName).toBe(true);
        // Every nu-metal band is limited to its albums of the genre's peak years.
        expect(option.title, option.bandName).toMatch(/^Era /);
      }
    }
  }, 60_000);

  it("keeps best scores per genre", async () => {
    const { game } = await createGame(deps, { playerId: PLAYER, genre: "emo", difficulty: "easy" });
    for (let n = 1; n <= 10; n++) {
      if (n > 1) await getQuestion(deps, { gameId: game.id, playerId: PLAYER, number: n });
      await answer(game.id, n, await answerFor(game.id, n));
    }
    expect((await bestScores(db, PLAYER, "emo", "easy")).entries.map((e) => e.score)).toEqual([10]);
    expect((await bestScores(db, PLAYER, "metalcore", "easy")).entries).toEqual([]);
    expect((await getGame(db, game.id, PLAYER)).genre).toBe("emo");
  }, 30_000);

  describe("guess times", () => {
    const at = (ms: number) => () => NOW + ms;
    const start = (gameId: string, round: number, ms: number, playerId = PLAYER) =>
      startRound(db, { gameId, playerId, round }, at(ms));
    const answerAt = (gameId: string, round: number, index: number, ms: number) =>
      answerRound(db, { gameId, playerId: PLAYER, round, optionIndex: index }, at(ms));

    it("times each guess from the clip's first play and adds up the game", async () => {
      const { game } = await createGame(deps, {
        playerId: PLAYER,
        genre: "metalcore",
        difficulty: "easy",
      });
      expect(game.totalTimeMs).toBe(0);
      await start(game.id, 1, 1_000);
      await start(game.id, 1, 4_000); // a replay or a reload keeps the first start
      const first = await answerAt(game.id, 1, 0, 3_500);
      expect(first.result.timeMs).toBe(2_500);
      expect(first.totalTimeMs).toBe(2_500);

      await getQuestion(deps, { gameId: game.id, playerId: PLAYER, number: 2 });
      await start(game.id, 2, 10_000);
      const second = await answerAt(game.id, 2, 0, 11_200);
      expect(second.result.timeMs).toBe(1_200);
      expect(second.totalTimeMs).toBe(3_700);
      // Answering again changes nothing.
      expect((await answerAt(game.id, 2, 1, 60_000)).totalTimeMs).toBe(3_700);

      const view = await getGame(db, game.id, PLAYER);
      expect(view.totalTimeMs).toBe(3_700);
      expect(view.results.map((r) => r.timeMs)).toEqual([2_500, 1_200]);
    });

    it("counts from the round's creation when the clip never played", async () => {
      // deps.now creates the round at NOW.
      const { game } = await createGame(deps, {
        playerId: PLAYER,
        genre: "metalcore",
        difficulty: "easy",
      });
      expect((await answerAt(game.id, 1, 0, 7_000)).result.timeMs).toBe(7_000);
    });

    it("ignores a start after the answer and checks the player and round", async () => {
      const { game } = await createGame(deps, {
        playerId: PLAYER,
        genre: "metalcore",
        difficulty: "easy",
      });
      expect(await errorCode(start(game.id, 1, 0, OTHER))).toBe("not_found");
      expect(await errorCode(start(game.id, 2, 0))).toBe("round_not_available");
      await start(game.id, 1, 500);
      await answerAt(game.id, 1, 0, 2_000);
      await start(game.id, 1, 1_900);
      const [row] = await db.select().from(rounds).where(eq(rounds.gameId, game.id));
      expect(row!.startedAt!.getTime()).toBe(NOW + 500);
      expect(row!.answerMs).toBe(1_500);
    });

    it("ranks equal scores by total time, faster first", async () => {
      const play = async (msPerRound: number) => {
        const { game } = await createGame(deps, {
          playerId: PLAYER,
          genre: "emo",
          difficulty: "medium",
        });
        for (let n = 1; n <= 10; n++) {
          if (n > 1) await getQuestion(deps, { gameId: game.id, playerId: PLAYER, number: n });
          await start(game.id, n, n * 100_000);
          await answerAt(game.id, n, await answerFor(game.id, n), n * 100_000 + msPerRound);
        }
      };
      await play(4_000);
      await play(1_500);
      await play(2_500);
      const { entries } = await bestScores(db, PLAYER, "emo", "medium");
      expect(entries.map((e) => [e.score, e.totalTimeMs])).toEqual([
        [10, 15_000],
        [10, 25_000],
        [10, 40_000],
      ]);
    }, 30_000);
  });

  it("uses the clip length of each difficulty", () => {
    expect(DIFFICULTY_SETTINGS.easy).toMatchObject({ clipMs: 3000, maxReplays: 3 });
    expect(DIFFICULTY_SETTINGS.medium).toMatchObject({ clipMs: 2000, maxReplays: 2 });
    expect(DIFFICULTY_SETTINGS.hard).toMatchObject({ clipMs: 1000, maxReplays: 1 });
  });
});
