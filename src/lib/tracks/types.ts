import { z } from "zod";

/**
 * A band's track as cached from /artist/{id}/top or one of the band's albums.
 * Never contains a preview URL (they expire).
 */
export const cachedTrackSchema = z.object({
  id: z.number().int().positive(),
  bandId: z.number().int().positive(),
  title: z.string().min(1),
  /** Deezer album ID, to keep only a band's chosen albums (see Band.albums). */
  albumId: z.number().int().nonnegative(),
  albumTitle: z.string(),
  /** album.cover_big (500×500) on Deezer's CDN, or null if the album has no cover. */
  coverUrl: z.string().nullable(),
  /** Deezer popularity score; higher is more popular. */
  rank: z.number().int().nonnegative(),
});

export type CachedTrack = z.infer<typeof cachedTrackSchema>;

export const cachedTracksSchema = z.array(cachedTrackSchema);

export interface Band {
  /** Deezer artist ID. */
  id: number;
  name: string;
  /**
   * Deezer album IDs to fetch besides the band's top tracks. In a genre band
   * (see bands.ts) these are the only albums its songs may come from.
   */
  albums?: readonly number[];
  /**
   * In a genre band (see bands.ts): the only songs (titles) it plays in that
   * genre, such as a decade playlist's hits. Not part of the track cache.
   */
  songs?: readonly string[];
}

/** A playable 30 s preview: signed URL plus the moment its signature runs out. */
export interface FreshPreview {
  url: string;
  expiresAt: Date;
}
