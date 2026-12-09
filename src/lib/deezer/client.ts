import { z } from "zod";
import { isInstrumental } from "../tracks/instrumental";
import { displayTitle, isMarkedCover, songKey } from "../tracks/song-key";
import type { CachedTrack, FreshPreview } from "../tracks/types";
import { DeezerError, DeezerHttp } from "./http";

/** What the game needs from Deezer. A fake implements it in tests. */
export interface TrackSource {
  /** A band's popular tracks where the band is the main artist, most popular first. */
  artistTopTracks(bandId: number): Promise<CachedTrack[]>;
  /** The tracks of one album where the band is the main artist, most popular first. */
  albumTracks(bandId: number, albumId: number): Promise<CachedTrack[]>;
  /** The band's number of Deezer fans: how famous it is (makes famous bands more likely answers). */
  artistFans(bandId: number): Promise<number>;
  /** A freshly signed preview URL for one track. */
  trackPreview(trackId: number): Promise<FreshPreview>;
}

const trackSchema = z.object({
  id: z.number().int().positive(),
  readable: z.boolean().optional(),
  title: z.string().min(1),
  rank: z.number().int().nonnegative().optional(),
  preview: z.string().optional(),
  artist: z.object({ id: z.number().int(), name: z.string() }),
  album: z.object({
    id: z.number().int().nonnegative().optional(),
    title: z.string().optional(),
    cover_big: z.string().nullish(),
  }),
});

const listSchema = z.object({ data: z.array(z.unknown()) });

const artistSchema = z.object({ nb_fan: z.number().int().nonnegative() });

const albumSchema = z.object({
  id: z.number().int().positive(),
  title: z.string(),
  cover_big: z.string().nullish(),
  nb_tracks: z.number().int().nonnegative(),
  tracks: listSchema,
});

/** Signed preview URLs carry `exp=<unix seconds>` in their `hdnea` token. */
const EXPIRY = /[?&~]hdnea=exp=(\d+)|[~?&]exp=(\d+)/;
/** Used when a URL has no readable expiry; previews are signed for ~15 min. */
export const FALLBACK_PREVIEW_LIFETIME_MS = 10 * 60_000;

export function previewExpiry(url: string, now: number = Date.now()): Date {
  const match = EXPIRY.exec(url);
  const seconds = Number(match?.[1] ?? match?.[2]);
  if (Number.isFinite(seconds) && seconds > 0) return new Date(seconds * 1000);
  return new Date(now + FALLBACK_PREVIEW_LIFETIME_MS);
}

const isPlayable = (preview: string | undefined): preview is string =>
  typeof preview === "string" && preview.startsWith("https://");

/** Remixes by other producers rarely sound like the band, so they are left out. */
const REMIX = /\bremix\b/i;

/**
 * Keeps tracks where the band is the main artist, that can be played and have a
 * preview, and drops remixes, marked covers, instrumentals and other releases of the same song
 * (keeping the most popular). Different releases of a song are told apart again
 * later (songPool() in bands.ts), after a band's albums have been chosen.
 */
export function toCachedTracks(bandId: number, items: unknown[]): CachedTrack[] {
  const bySong = new Map<string, CachedTrack>();
  for (const item of items) {
    const parsed = trackSchema.safeParse(item);
    if (!parsed.success) continue;
    const t = parsed.data;
    if (t.artist.id !== bandId || t.readable === false || !isPlayable(t.preview)) continue;
    if (REMIX.test(t.title) || isMarkedCover(t.title)) continue;
    // Before de-duplicating, so an instrumental version can't push out the sung one.
    if (isInstrumental({ bandId, title: t.title, albumTitle: t.album.title ?? "" })) continue;
    const track: CachedTrack = {
      id: t.id,
      bandId,
      title: displayTitle(t.title),
      albumId: t.album.id ?? 0,
      albumTitle: t.album.title ?? "",
      coverUrl: t.album.cover_big ?? null,
      rank: t.rank ?? 0,
    };
    const key = songKey(bandId, t.title);
    const existing = bySong.get(key);
    if (!existing || existing.rank < track.rank) bySong.set(key, track);
  }
  return [...bySong.values()].sort((a, b) => b.rank - a.rank);
}

export class DeezerTrackSource implements TrackSource {
  constructor(private readonly http: DeezerHttp = new DeezerHttp()) {}

  async artistTopTracks(bandId: number): Promise<CachedTrack[]> {
    const body = listSchema.parse(await this.http.get(`/artist/${bandId}/top?limit=50`));
    return toCachedTracks(bandId, body.data);
  }

  async albumTracks(bandId: number, albumId: number): Promise<CachedTrack[]> {
    const album = albumSchema.parse(await this.http.get(`/album/${albumId}`));
    // /album/{id} lists the first 25 tracks only; the rest come from its track list.
    const items =
      album.tracks.data.length < album.nb_tracks
        ? listSchema.parse(await this.http.get(`/album/${albumId}/tracks?limit=${album.nb_tracks}`))
            .data
        : album.tracks.data;
    // Track list items have no album; every track gets the album it was listed in.
    const albumInfo = { id: album.id, title: album.title, cover_big: album.cover_big ?? null };
    return toCachedTracks(
      bandId,
      items.map((item) =>
        item && typeof item === "object" ? { ...item, album: albumInfo } : item,
      ),
    );
  }

  async artistFans(bandId: number): Promise<number> {
    const parsed = artistSchema.safeParse(await this.http.get(`/artist/${bandId}`));
    if (!parsed.success) throw new DeezerError(`Unexpected artist payload for ${bandId}`, false);
    return parsed.data.nb_fan;
  }

  async trackPreview(trackId: number): Promise<FreshPreview> {
    const parsed = trackSchema.safeParse(await this.http.get(`/track/${trackId}`));
    if (!parsed.success) throw new DeezerError(`Unexpected track payload for ${trackId}`, false);
    const { preview, readable } = parsed.data;
    if (readable === false || !isPlayable(preview)) {
      throw new DeezerError(`Track ${trackId} has no playable preview`, false);
    }
    return { url: preview, expiresAt: previewExpiry(preview) };
  }
}

const globalForSource = globalThis as unknown as { __trackSource?: TrackSource };

/** One shared source per server process, so all requests share one throttle. */
export function getTrackSource(): TrackSource {
  globalForSource.__trackSource ??= new DeezerTrackSource();
  return globalForSource.__trackSource;
}
