import { describe, expect, it } from "vitest";
import {
  DeezerTrackSource,
  FALLBACK_PREVIEW_LIFETIME_MS,
  previewExpiry,
  toCachedTracks,
} from "./client";
import type { DeezerHttp } from "./http";

const PREVIEW =
  "https://cdnt-preview.dzcdn.net/api/1/1/f/4/f/0/abc.mp3?hdnea=exp=1796676703~acl=/api/1/1/f/4/f/0/abc.mp3*~data=user_id=0,application_id=42~hmac=f8e9";

const track = (over: Record<string, unknown> = {}) => ({
  id: 1,
  readable: true,
  title: "Animals",
  rank: 600_000,
  preview: PREVIEW,
  artist: { id: 159126, name: "Architects" },
  album: { id: 211, title: "For Those That Wish To Exist", cover_big: "https://cdn/c/500x500.jpg" },
  ...over,
});

describe("previewExpiry", () => {
  it("reads the exp= timestamp from the signed URL", () => {
    expect(previewExpiry(PREVIEW).getTime()).toBe(1796676703 * 1000);
  });

  it("falls back to a short lifetime when the URL has no expiry", () => {
    expect(previewExpiry("https://example.com/a.mp3", 1000).getTime()).toBe(
      1000 + FALLBACK_PREVIEW_LIFETIME_MS,
    );
  });
});

describe("toCachedTracks", () => {
  it("keeps only tracks where the band is the main artist", () => {
    const tracks = toCachedTracks(159126, [
      track({ id: 1 }),
      track({ id: 2, title: "Guest spot", artist: { id: 999, name: "Someone Else" } }),
    ]);
    expect(tracks.map((t) => t.id)).toEqual([1]);
  });

  it("drops unreadable tracks, tracks without a preview and malformed items", () => {
    const tracks = toCachedTracks(159126, [
      track({ id: 1, readable: false }),
      track({ id: 2, preview: "" }),
      track({ id: 4, title: "The Sound of Silence (CYRIL Remix)" }),
      { id: "nope" },
      track({ id: 3, title: "Doomed" }),
    ]);
    expect(tracks.map((t) => t.id)).toEqual([3]);
  });

  it("drops instrumental versions, by title or album, but keeps the sung song", () => {
    const tracks = toCachedTracks(159126, [
      track({ id: 1, title: "Sugar (Instrumental)", rank: 900 }),
      track({ id: 2, title: "Sugar", rank: 100 }),
      track({ id: 3, title: "Unaware", album: { title: "Arms Instrumentals", cover_big: null } }),
      track({ id: 4, title: "Get It Right (Instrumental Version)" }),
    ]);
    expect(tracks.map((t) => t.id)).toEqual([2]);
  });

  it("keeps one release per song, the most popular, sorted by rank", () => {
    const tracks = toCachedTracks(159126, [
      track({ id: 1, title: "Doomed", rank: 100 }),
      track({ id: 2, title: "Doomed (Live)", rank: 300 }),
      track({ id: 3, title: "Gravedigger", rank: 200 }),
    ]);
    expect(tracks.map((t) => [t.id, t.title])).toEqual([
      [2, "Doomed (Live)"],
      [3, "Gravedigger"],
    ]);
  });

  it("stores the album's cover_big and never the preview URL", () => {
    const [t] = toCachedTracks(159126, [track()]);
    expect(t).toEqual({
      id: 1,
      bandId: 159126,
      title: "Animals",
      albumId: 211,
      albumTitle: "For Those That Wish To Exist",
      coverUrl: "https://cdn/c/500x500.jpg",
      rank: 600_000,
    });
  });
});

describe("DeezerTrackSource.albumTracks", () => {
  it("reads every track of a long album and gives each the album it came from", async () => {
    // /album/{id} lists 25 tracks; the album has 27, so its track list is read too.
    const listed = Array.from({ length: 27 }, (_, i) => {
      const { album: _album, ...rest } = track({
        id: i + 1,
        title: `Song ${i + 1}`,
        rank: 1000 - i,
      });
      return rest;
    });
    const paths: string[] = [];
    const http = {
      get: async (path: string) => {
        paths.push(path);
        if (path === "/album/5") {
          return {
            id: 5,
            title: "Hybrid Theory",
            cover_big: "https://cdn/ht.jpg",
            nb_tracks: 27,
            tracks: { data: listed.slice(0, 25) },
          };
        }
        return { data: listed };
      },
    } as unknown as DeezerHttp;
    const tracks = await new DeezerTrackSource(http).albumTracks(159126, 5);
    expect(paths).toEqual(["/album/5", "/album/5/tracks?limit=27"]);
    expect(tracks).toHaveLength(27);
    expect(tracks[0]).toMatchObject({
      id: 1,
      albumId: 5,
      albumTitle: "Hybrid Theory",
      coverUrl: "https://cdn/ht.jpg",
    });
  });
});
