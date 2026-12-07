import { describe, expect, it } from "vitest";
import seed from "../data/metalcore-bands.json";
import { ADDED_BANDS, BANDS, REMOVED_BANDS, SONG_LIMITS, songPool } from "./bands";
import type { CachedTrack } from "./tracks/types";

const track = (id: number, rank: number): CachedTrack => ({
  id,
  bandId: 536,
  title: `Song ${id}`,
  albumTitle: "",
  coverUrl: null,
  rank,
});

describe("band list", () => {
  it("is the metalcore seed list, without the removed bands, plus the added ones", () => {
    expect(seed.bands).toHaveLength(92);
    expect(BANDS).toHaveLength(92 - REMOVED_BANDS.size + ADDED_BANDS.length);
    expect(new Set(BANDS.map((b) => b.id)).size).toBe(BANDS.length);
    const names = BANDS.map((b) => b.name);
    for (const removed of ["Halestorm", "Jutes", "Black Tide", "Caliban"]) {
      expect(names).not.toContain(removed);
    }
    expect(names).toContain("Architects");
    expect(BANDS).toContainEqual({ id: 7035, name: "RED" });
  });

  it("has song limits only for bands in the game", () => {
    expect(SONG_LIMITS.size).toBe(32);
    for (const [id, { name, songs }] of SONG_LIMITS) {
      expect(BANDS.find((b) => b.id === id)?.name).toBe(name);
      expect(songs).toBeGreaterThan(0);
    }
    expect(SONG_LIMITS.get(536)).toEqual({ name: "Machine Head", songs: 5 });
    expect(SONG_LIMITS.get(390124)).toEqual({ name: "Ice Nine Kills", songs: 25 });
    // Changed to these values on request.
    expect(
      Object.fromEntries([...SONG_LIMITS.values()].map((l) => [l.name, l.songs])),
    ).toMatchObject({
      "Bad Wolves": 2,
      "Fire From the Gods": 2,
      "Sonic Syndicate": 2,
      "I See Stars": 2,
      "Stone Sour": 5,
      Disturbed: 5,
      "Papa Roach": 10,
      "Pop Evil": 3,
      "Breaking Benjamin": 7,
      "Holding Absence": 2,
      Wildways: 3,
    });
  });
});

describe("songPool", () => {
  it("keeps a limited band's N most popular songs, most popular first", () => {
    const tracks = [10, 70, 30, 90, 50, 20, 80].map((rank, i) => track(i + 1, rank));
    // Machine Head is limited to 5 songs.
    expect(songPool(536, tracks).map((t) => t.rank)).toEqual([90, 80, 70, 50, 30]);
  });

  it("keeps every song of a band without a limit", () => {
    const tracks = [10, 70, 30].map((rank, i) => track(i + 1, rank));
    // Architects has no limit.
    expect(songPool(159126, tracks).map((t) => t.rank)).toEqual([70, 30, 10]);
  });
});
