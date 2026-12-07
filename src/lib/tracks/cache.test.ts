import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrackSource } from "../deezer/client";
import type { AppDatabase, Connection } from "../db/open";
import { bandTracks } from "../db/schema";
import { createTestDb, resetTestDb } from "../db/test-db";
import { getBandTracks, loadAllBandTracks, TOP_TRACKS_TTL_MS } from "./cache";
import type { CachedTrack } from "./types";

const t = (bandId: number, id: number): CachedTrack => ({
  id,
  bandId,
  title: `Song ${id}`,
  albumTitle: "Album",
  coverUrl: null,
  rank: id,
});

function fakeSource(fail = new Set<number>()) {
  const artistTopTracks = vi.fn(async (bandId: number) => {
    if (fail.has(bandId)) throw new Error("boom");
    return [t(bandId, bandId * 10)];
  });
  const source: TrackSource = {
    artistTopTracks,
    trackPreview: async () => ({ url: "https://x", expiresAt: new Date() }),
  };
  return { source, artistTopTracks };
}

describe("band track cache", () => {
  let connection: Connection;
  let db: AppDatabase;
  beforeAll(async () => {
    connection = await createTestDb();
    db = connection.db;
  });
  afterAll(() => connection.close());
  beforeEach(() => resetTestDb(db));

  it("fetches once and serves from the database for 24 h", async () => {
    const { source, artistTopTracks } = fakeSource();
    await getBandTracks(db, source, 1, 0);
    await getBandTracks(db, source, 1, TOP_TRACKS_TTL_MS - 1);
    expect(artistTopTracks).toHaveBeenCalledTimes(1);
    await getBandTracks(db, source, 1, TOP_TRACKS_TTL_MS + 1);
    expect(artistTopTracks).toHaveBeenCalledTimes(2);
  });

  it("drops instrumentals from rows cached before they were filtered", async () => {
    const { source, artistTopTracks } = fakeSource();
    await db.insert(bandTracks).values({
      bandId: 1,
      tracks: [t(1, 10), { ...t(1, 11), title: "Song 11 (Instrumental)" }],
      fetchedAt: new Date(0),
    });
    await expect(getBandTracks(db, source, 1, 1000)).resolves.toEqual([t(1, 10)]);
    expect(artistTopTracks).not.toHaveBeenCalled();
  });

  it("falls back to stale data when Deezer fails", async () => {
    await getBandTracks(db, fakeSource().source, 1, 0);
    const failing = fakeSource(new Set([1]));
    await expect(getBandTracks(db, failing.source, 1, TOP_TRACKS_TTL_MS * 2)).resolves.toEqual([
      t(1, 10),
    ]);
  });

  it("loads all bands, shares concurrent requests and reports failures", async () => {
    const { source, artistTopTracks } = fakeSource(new Set([3]));
    const bands = [1, 2, 3].map((id) => ({ id, name: `Band ${id}` }));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const [a, b] = await Promise.all([
      loadAllBandTracks(db, source, bands, 0),
      loadAllBandTracks(db, source, bands, 0),
    ]);
    expect([...a.tracksByBand.keys()].sort()).toEqual([1, 2]);
    expect(a.failed).toEqual([3]);
    expect(b.tracksByBand.size).toBe(2);
    // Bands 1 and 2 were fetched once even though two loads ran at the same time.
    expect(artistTopTracks.mock.calls.filter(([id]) => id === 1)).toHaveLength(1);
  });

  it("refreshes bands older than maxAgeMs, so a scheduled job can keep the cache young", async () => {
    const { source, artistTopTracks } = fakeSource();
    const bands = [{ id: 1, name: "Band 1" }];
    await loadAllBandTracks(db, source, bands, 0);
    const hours = (h: number) => h * 60 * 60 * 1000;
    // 13 h later: still fresh for the normal 24 h rule, stale for a 12 h rule.
    await loadAllBandTracks(db, source, bands, hours(13));
    expect(artistTopTracks).toHaveBeenCalledTimes(1);
    await loadAllBandTracks(db, source, bands, hours(13), hours(12));
    expect(artistTopTracks).toHaveBeenCalledTimes(2);
  });

  it("stores Deezer IDs above 2^31, which a plain integer column could not hold", async () => {
    const big = 4_322_912_912;
    const { source } = fakeSource();
    await db.insert(bandTracks).values({
      bandId: big,
      tracks: [t(big, big)],
      fetchedAt: new Date(0),
    });
    await expect(getBandTracks(db, source, big, 1000)).resolves.toEqual([t(big, big)]);
  });
});
