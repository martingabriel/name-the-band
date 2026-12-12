import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrackSource } from "../deezer/client";
import type { AppDatabase, Connection } from "../db/open";
import { bandTracks } from "../db/schema";
import { createTestDb, resetTestDb } from "../db/test-db";
import {
  getBandTracks,
  loadAllBandTracks,
  sourceKey,
  staleBands,
  TOP_TRACKS_TTL_MS,
} from "./cache";
import type { Band, CachedTrack } from "./types";

const t = (bandId: number, id: number, albumId = 1): CachedTrack => ({
  id,
  bandId,
  title: `Song ${id}`,
  albumId,
  albumTitle: "Album",
  coverUrl: null,
  rank: id,
});

const band = (id: number, albums?: number[]): Band =>
  albums ? { id, name: `Band ${id}`, albums } : { id, name: `Band ${id}` };

function fakeSource(fail = new Set<number>()) {
  const artistTopTracks = vi.fn(async (bandId: number) => {
    if (fail.has(bandId)) throw new Error("boom");
    return [t(bandId, bandId * 10)];
  });
  // Album N has one track, ID N * 1000 (the band's top track appears there too).
  const albumTracks = vi.fn(async (bandId: number, albumId: number) => [
    t(bandId, albumId * 1000, albumId),
    t(bandId, bandId * 10),
  ]);
  const artistFans = vi.fn(async (bandId: number) => bandId * 1000);
  const source: TrackSource = {
    artistTopTracks,
    albumTracks,
    artistFans,
    trackPreview: async () => ({ url: "https://x", expiresAt: new Date() }),
  };
  return { source, artistTopTracks, albumTracks, artistFans };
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

  it("loads at most `concurrency` bands at once", async () => {
    const { source } = fakeSource();
    let active = 0;
    let peak = 0;
    const slow: TrackSource = {
      ...source,
      artistTopTracks: async (bandId) => {
        peak = Math.max(peak, ++active);
        await new Promise((r) => setTimeout(r, 5));
        active--;
        return source.artistTopTracks(bandId);
      },
    };
    const bands = Array.from({ length: 10 }, (_, i) => band(i + 1));
    const result = await loadAllBandTracks(db, slow, bands, 0, TOP_TRACKS_TTL_MS, 3);
    expect(peak).toBe(3);
    expect(result.tracksByBand.size).toBe(10);
  });

  it("lists stale bands: missing or for another album list first, then the oldest", async () => {
    const { source } = fakeSource();
    const day = 24 * 60 * 60 * 1000;
    await getBandTracks(db, source, band(1), 0);
    await getBandTracks(db, source, band(2), 2 * day);
    await getBandTracks(db, source, band(3), 4 * day);
    const bands = [band(1), band(2), band(3, [7]), band(4)];
    // At day 5 with a 2-day limit: band 3 (cached for another album list) and
    // band 4 (never fetched) in list order, then band 1 (5 days old), band 2 (3).
    expect((await staleBands(db, bands, 5 * day, 2 * day)).map((b) => b.id)).toEqual([3, 4, 1, 2]);
    expect((await staleBands(db, [band(3)], 5 * day, 2 * day)).map((b) => b.id)).toEqual([]);
  });

  it("fetches once and serves from the database for the TTL (7 days)", async () => {
    const { source, artistTopTracks } = fakeSource();
    await getBandTracks(db, source, band(1), 0);
    await getBandTracks(db, source, band(1), TOP_TRACKS_TTL_MS - 1);
    expect(artistTopTracks).toHaveBeenCalledTimes(1);
    await getBandTracks(db, source, band(1), TOP_TRACKS_TTL_MS + 1);
    expect(artistTopTracks).toHaveBeenCalledTimes(2);
  });

  it("drops instrumentals from rows cached before they were filtered", async () => {
    const { source, artistTopTracks } = fakeSource();
    await db.insert(bandTracks).values({
      bandId: 1,
      tracks: [t(1, 10), { ...t(1, 11), title: "Song 11 (Instrumental)" }],
      fetchedAt: new Date(0),
      source: "top",
      fans: 5,
    });
    await expect(getBandTracks(db, source, band(1), 1000)).resolves.toEqual([t(1, 10)]);
    expect(artistTopTracks).not.toHaveBeenCalled();
  });

  it("falls back to stale data when Deezer fails", async () => {
    await getBandTracks(db, fakeSource().source, band(1), 0);
    const failing = fakeSource(new Set([1]));
    await expect(
      getBandTracks(db, failing.source, band(1), TOP_TRACKS_TTL_MS * 2),
    ).resolves.toEqual([t(1, 10)]);
  });

  it("loads all bands, shares concurrent requests and reports failures", async () => {
    const { source, artistTopTracks } = fakeSource(new Set([3]));
    const bands = [1, 2, 3].map((id) => band(id));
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
    const bands = [band(1)];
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
      source: "top",
      fans: 5,
    });
    await expect(getBandTracks(db, source, band(big), 1000)).resolves.toEqual([t(big, big)]);
  });

  it("fetches a band's albums with its top tracks, each track once", async () => {
    const { source, artistTopTracks, albumTracks } = fakeSource();
    const tracks = await getBandTracks(db, source, band(1, [7, 8]), 0);
    expect(artistTopTracks).toHaveBeenCalledTimes(1);
    expect(albumTracks.mock.calls).toEqual([
      [1, 7],
      [1, 8],
    ]);
    expect(tracks).toEqual([t(1, 8000, 8), t(1, 7000, 7), t(1, 10)]);
  });

  it("fetches again when a band's album list changes", async () => {
    const { source, artistTopTracks } = fakeSource();
    await getBandTracks(db, source, band(1, [7]), 0);
    await getBandTracks(db, source, band(1, [7]), 1000);
    expect(artistTopTracks).toHaveBeenCalledTimes(1);
    expect(sourceKey(band(1, [8, 7, 7]))).toBe("top+7,8");
    await expect(getBandTracks(db, source, band(1, [7, 8]), 2000)).resolves.toContainEqual(
      t(1, 8000, 8),
    );
    expect(artistTopTracks).toHaveBeenCalledTimes(2);
  });

  it("fetches again rows cached before tracks had an album ID", async () => {
    const { source, artistTopTracks } = fakeSource();
    const { albumId: _, ...old } = t(1, 10);
    await db.insert(bandTracks).values({
      bandId: 1,
      tracks: [old as CachedTrack],
      fetchedAt: new Date(0),
      source: "top",
      fans: 5,
    });
    await expect(getBandTracks(db, source, band(1), 1000)).resolves.toEqual([t(1, 10)]);
    expect(artistTopTracks).toHaveBeenCalledTimes(1);
  });

  it("keeps each band's fans and returns them with the tracks", async () => {
    const { source, artistFans } = fakeSource();
    const bands = [band(1), band(2)];
    const first = await loadAllBandTracks(db, source, bands, 0);
    expect([...first.fansByBand]).toEqual([
      [1, 1000],
      [2, 2000],
    ]);
    // Served from the cache, fans included.
    const second = await loadAllBandTracks(db, source, bands, 1000);
    expect(second.fansByBand.get(2)).toBe(2000);
    expect(artistFans).toHaveBeenCalledTimes(2);
  });

  it("fetches again rows cached before fans were kept", async () => {
    const { source, artistTopTracks } = fakeSource();
    await db.insert(bandTracks).values({
      bandId: 1,
      tracks: [t(1, 10)],
      fetchedAt: new Date(0),
      source: "top",
    });
    const { fansByBand } = await loadAllBandTracks(db, source, [band(1)], 1000);
    expect(artistTopTracks).toHaveBeenCalledTimes(1);
    expect(fansByBand.get(1)).toBe(1000);
  });
});
