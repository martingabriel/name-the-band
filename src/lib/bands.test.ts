import { describe, expect, it } from "vitest";
import seed from "../data/metalcore-bands.json";
import {
  ADDED_BANDS,
  BANDS,
  cacheBands,
  FAME_TIER_OVERRIDES,
  GENRE_BANDS,
  REMOVED_BANDS,
  SONG_LIMITS,
  SONG_PICKS,
  songPool,
} from "./bands";
import { GENRES } from "./game/config";
import type { Band, CachedTrack } from "./tracks/types";

const track = (id: number, rank: number, albumId = 1, title = `Song ${id}`): CachedTrack => ({
  id,
  bandId: 536,
  title,
  albumId,
  albumTitle: "",
  coverUrl: null,
  rank,
});

const names = (bands: readonly Band[]) => bands.map((b) => b.name);
const machineHead: Band = { id: 536, name: "Machine Head" };

describe("band lists", () => {
  it("metalcore is the seed list, without the removed bands, plus the added ones", () => {
    const metalcore = GENRE_BANDS.metalcore;
    expect(seed.bands).toHaveLength(92);
    expect(metalcore).toHaveLength(92 - REMOVED_BANDS.size + ADDED_BANDS.length);
    expect(REMOVED_BANDS.size).toBe(10);
    for (const removed of [
      "Halestorm",
      "Jutes",
      "Black Tide",
      "Caliban",
      "Papa Roach",
      "Avenged Sevenfold",
      "Disturbed",
      "Three Days Grace",
      "Breaking Benjamin",
      "Stone Sour",
    ]) {
      expect(names(metalcore)).not.toContain(removed);
    }
    expect(names(metalcore)).toContain("Architects");
    expect(metalcore).toContainEqual({ id: 7035, name: "RED" });
  });

  it("pop-punk has the confirmed bands", () => {
    const popPunk = names(GENRE_BANDS["pop-punk"]);
    expect(popPunk).toHaveLength(51);
    for (const band of ["blink-182", "Sum 41", "Fall Out Boy", "Paramore", "Green Day"]) {
      expect(popPunk).toContain(band);
    }
    // Added on request.
    for (const band of ["Billy Talent", "Rise Against", "mgk", "hellogoodbye"]) {
      expect(popPunk).toContain(band);
    }
    // Removed on request: not pop-punk.
    for (const band of ["My Chemical Romance", "Panic! At the Disco", "Taking Back Sunday"]) {
      expect(popPunk).not.toContain(band);
    }
    // mgk: only its pop-punk album, Tickets To My Downfall (three editions).
    expect(GENRE_BANDS["pop-punk"].find((b) => b.name === "mgk")?.albums).toEqual([
      174373222, 176538582, 840084492,
    ]);
  });

  it("emo and nu-metal have their bands, nu-metal limited to albums of its peak years", () => {
    expect(GENRE_BANDS.emo).toHaveLength(50);
    expect(names(GENRE_BANDS.emo)).toEqual(
      expect.arrayContaining(["My Chemical Romance", "Taking Back Sunday", "Sleeping With Sirens"]),
    );
    expect(GENRE_BANDS["nu-metal"]).toHaveLength(32);
    expect(names(GENRE_BANDS["nu-metal"])).toEqual(
      expect.arrayContaining(["Linkin Park", "Korn", "Limp Bizkit", "Slipknot", "Papa Roach"]),
    );
    for (const band of GENRE_BANDS["nu-metal"]) {
      expect(band.albums?.length, band.name).toBeGreaterThan(0);
    }
  });

  it("has no duplicates in a genre, and a band shared by genres is the same band", () => {
    for (const genre of GENRES) {
      const ids = GENRE_BANDS[genre].map((b) => b.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
    expect(new Set(BANDS.map((b) => b.id)).size).toBe(BANDS.length);
    // Paramore is pop-punk and emo.
    expect(GENRE_BANDS["pop-punk"]).toContainEqual({ id: 10977, name: "Paramore" });
    expect(GENRE_BANDS.emo).toContainEqual({ id: 10977, name: "Paramore" });
    expect(BANDS.filter((b) => b.id === 10977)).toHaveLength(1);
  });

  it("caches a band with the albums of all its genres", () => {
    for (const genre of GENRES) {
      for (const band of cacheBands(genre)) {
        expect(band, band.name).toEqual(BANDS.find((b) => b.id === band.id));
      }
    }
    // Papa Roach is in nu-metal (its era albums) and 00s hits (Last Resort's album).
    const papaRoach = (bands: readonly Band[]) => bands.find((b) => b.name === "Papa Roach");
    const genreAlbums = [
      ...(papaRoach(GENRE_BANDS["nu-metal"])?.albums ?? []),
      ...(papaRoach(GENRE_BANDS["00s"])?.albums ?? []),
    ];
    expect(papaRoach(BANDS)?.albums).toEqual([...new Set(genreAlbums)]);
    // The cache entry carries no songs: those belong to the genre.
    expect(BANDS.some((b) => b.songs)).toBe(false);
  });

  it("80s metal keeps every band to its 1980s albums", () => {
    const metal = GENRE_BANDS["80s-metal"];
    expect(metal).toHaveLength(45);
    expect(names(metal)).toEqual(
      expect.arrayContaining(["Iron Maiden", "Metallica", "Judas Priest", "Mötley Crüe", "Slayer"]),
    );
    for (const band of metal) {
      expect(band.albums?.length, band.name).toBeGreaterThan(0);
      expect(band.songs, band.name).toBeUndefined();
    }
  });

  it("the decade playlists have 200 hits each, every artist with its songs and their albums", () => {
    for (const decade of ["80s", "90s", "00s"] as const) {
      const bands = GENRE_BANDS[decade];
      expect(
        bands.reduce((n, b) => n + (b.songs?.length ?? 0), 0),
        decade,
      ).toBe(200);
      for (const band of bands) {
        expect(band.songs?.length, band.name).toBeGreaterThan(0);
        expect(band.albums?.length, band.name).toBeGreaterThan(0);
      }
    }
    const songsOf = (decade: "80s" | "90s" | "00s", name: string) =>
      GENRE_BANDS[decade].find((b) => b.name === name)?.songs ?? [];
    expect(songsOf("80s", "a-ha")).toContain("Take on Me");
    expect(songsOf("90s", "Nirvana")).toContain("Smells Like Teen Spirit");
    expect(songsOf("00s", "The Killers")).toContain("Mr. Brightside");
  });

  it("moves Five Finger Death Punch down to the small bands and While She Sleeps up to the big ones", () => {
    expect(
      Object.fromEntries([...FAME_TIER_OVERRIDES.values()].map((o) => [o.name, o.tier])),
    ).toEqual({ "Five Finger Death Punch": "small", "While She Sleeps": "big" });
    for (const [id, { name }] of FAME_TIER_OVERRIDES) {
      expect(GENRE_BANDS.metalcore.find((b) => b.id === id)?.name).toBe(name);
    }
  });

  it("has song picks only for bands in the game", () => {
    expect(Object.fromEntries([...SONG_PICKS.values()].map((p) => [p.name, p.titles]))).toEqual({
      Wildways: ["Till I Die"],
    });
    for (const [id, { name }] of SONG_PICKS) {
      expect(BANDS.find((b) => b.id === id)?.name).toBe(name);
      expect(SONG_LIMITS.has(id)).toBe(false);
    }
  });

  it("has song limits only for bands in the game", () => {
    expect(SONG_LIMITS.size).toBe(48);
    for (const [id, { name, songs }] of SONG_LIMITS) {
      expect(BANDS.find((b) => b.id === id)?.name).toBe(name);
      expect(songs).toBeGreaterThan(0);
    }
    const limits = Object.fromEntries([...SONG_LIMITS.values()].map((l) => [l.name, l.songs]));
    // Set on request.
    expect(limits).toMatchObject({
      "Ice Nine Kills": 25,
      "Bad Wolves": 2,
      "Sonic Syndicate": 2,
      "I See Stars": 2,
      Disturbed: 5,
      "Papa Roach": 10,
      "Pop Evil": 3,
      "Lost Society": 1,
      "Fire From the Gods": 1,
      Fightstar: 3,
      "The Raven Age": 3,
      Caskets: 1,
      "Holding Absence": 1,
      "Five Finger Death Punch": 2,
      "Black Veil Brides": 2,
      "Killswitch Engage": 5,
      "Machine Head": 3,
      "In Flames": 3,
      RED: 5,
      Ramones: 5,
      McFly: 3,
      "Jimmy Eat World": 10,
      "Bowling for Soup": 3,
      "Mayday Parade": 10,
      "Against The Current": 15,
      "Set It Off": 10,
      "We The Kings": 3,
      "The Maine": 10,
      Zebrahead: 3,
      "Brand New": 5,
      "Alkaline Trio": 15,
      Descendents: 1,
      MxPx: 1,
      "Relient K": 1,
      Busted: 1,
      "The Academy Is...": 1,
      "The Ataris": 1,
      hellogoodbye: 1,
    });
  });
});

describe("songPool", () => {
  it("keeps a limited band's N most popular songs, most popular first", () => {
    const tracks = [10, 70, 30, 90, 50, 20, 80].map((rank, i) => track(i + 1, rank));
    // Machine Head is limited to 3 songs.
    expect(songPool(machineHead, tracks).map((t) => t.rank)).toEqual([90, 80, 70]);
  });

  it("keeps only a band's picked songs, in every release", () => {
    const wildways = { id: 6043452, name: "Wildways" };
    const tracks = [
      track(1, 900, 1, "Мрак"),
      track(2, 500, 1, "Till I Die"),
      track(3, 700, 2, "Till I Die (Live)"),
      track(4, 400, 1, "Cvety (Acoustic)"),
    ];
    expect(songPool(wildways, tracks).map((t) => t.id)).toEqual([3]);
  });

  it("keeps only a genre band's own songs, from its albums", () => {
    const band = { id: 1, name: "Hit maker", albums: [7], songs: ["Hit"] };
    const tracks = [
      track(1, 900, 99, "Hit"), // another album
      track(2, 500, 7, "Hit (2016 Remaster)"),
      track(3, 800, 7, "Deep cut"),
    ];
    expect(songPool(band, tracks).map((t) => t.id)).toEqual([2]);
  });

  it("keeps every song of a band without a limit", () => {
    const tracks = [10, 70, 30].map((rank, i) => track(i + 1, rank));
    // Architects has no limit.
    const architects = { id: 159126, name: "Architects" };
    expect(songPool(architects, tracks).map((t) => t.rank)).toEqual([70, 30, 10]);
  });

  it("keeps only a band's albums, one release per song, before applying the limit", () => {
    const band = { id: 1, name: "Era band", albums: [7, 8] };
    const tracks = [
      track(1, 900, 99, "Hit"), // a compilation: not one of the albums
      track(2, 500, 7, "Hit"),
      track(3, 600, 8, "Hit (Remastered)"), // the same song on another edition
      track(4, 400, 7, "Deep cut"),
      track(5, 800, 99, "Later single"),
    ];
    expect(songPool(band, tracks).map((t) => t.id)).toEqual([3, 4]);
  });
});
