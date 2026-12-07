import { z } from "zod";

/** A band's track as cached from /artist/{id}/top. Never contains a preview URL (they expire). */
export const cachedTrackSchema = z.object({
  id: z.number().int().positive(),
  bandId: z.number().int().positive(),
  title: z.string().min(1),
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
}

/** A playable 30 s preview: signed URL plus the moment its signature runs out. */
export interface FreshPreview {
  url: string;
  expiresAt: Date;
}
