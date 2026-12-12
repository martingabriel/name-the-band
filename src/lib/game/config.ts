/** Genres, then decade playlists (each decade's biggest hits across genres). */
export const GENRES = [
  "metalcore",
  "pop-punk",
  "emo",
  "nu-metal",
  "80s-metal",
  "80s",
  "90s",
  "00s",
] as const;
export type Genre = (typeof GENRES)[number];

export const GENRE_LABELS: Record<Genre, string> = {
  metalcore: "Metalcore",
  "pop-punk": "Pop-punk",
  emo: "Emo",
  "nu-metal": "Nu-metal",
  "80s-metal": "80s Metal",
  "80s": "80s Hits",
  "90s": "90s Hits",
  "00s": "00s Hits",
};

/** Games started without a genre (older clients) are metalcore, the original game. */
export const DEFAULT_GENRE: Genre = "metalcore";

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export interface DifficultySettings {
  label: string;
  /** Length of the snippet the player hears. */
  clipMs: number;
  /** Replays allowed after the automatic first play. */
  maxReplays: number;
  /**
   * Only each band's N most popular songs are used (answers and wrong options),
   * or null for all of them.
   */
  songsPerBand: number | null;
}

/** Every round auto-plays the clip once; the player may then replay it `maxReplays` times. */
export const DIFFICULTY_SETTINGS: Record<Difficulty, DifficultySettings> = {
  easy: { label: "Easy", clipMs: 3_000, maxReplays: 3, songsPerBand: 3 },
  medium: { label: "Medium", clipMs: 2_000, maxReplays: 2, songsPerBand: null },
  hard: { label: "Hard", clipMs: 1_000, maxReplays: 1, songsPerBand: null },
};

export const TOTAL_ROUNDS = 10;
export const OPTIONS_PER_ROUND = 5;

/** Deezer previews are 30 s long; clips never start in the first or last 2 s. */
export const PREVIEW_MS = 30_000;
export const EDGE_MARGIN_MS = 2_000;

/** After answering, the song carries on from where the clip ended for this long. */
export const REVEAL_MS = 10_000;

/**
 * Latest point a clip may end, so the reveal still fits in the preview:
 * 20 s, which also keeps clips away from the preview's last 2 s.
 */
export const LATEST_CLIP_END_MS = PREVIEW_MS - Math.max(EDGE_MARGIN_MS, REVEAL_MS);

/** Bands are grouped by fame (Deezer fans) to set how many answers per game come from each. */
export const FAME_TIERS = ["big", "mid", "small"] as const;
export type FameTier = (typeof FAME_TIERS)[number];

/** Fans from which a band is big or mid-size; fewer fans: small. Unknown fans count as mid-size. */
export const FAME_TIER_MIN_FANS = { big: 500_000, mid: 100_000 } as const;

/**
 * Answers per game from each group, in random order: famous bands most of the
 * game, a few small ones for a challenge. Adds up to TOTAL_ROUNDS.
 */
export const ANSWERS_PER_TIER: Readonly<Record<FameTier, number>> = { big: 5, mid: 3, small: 2 };

/**
 * A group gets at most this share of its bands' count in answers per game, so no
 * band is the answer in (much) more than 60 % of games. Answers a group can't
 * take move to the next smaller group (emo has only 5 big bands: 3 big, 5 mid).
 */
export const MAX_ANSWER_SHARE = 0.6;

/** The correct song is one of the band's N most popular tracks, so it is guessable. */
export const CORRECT_POOL_SIZE = 10;
/** Wrong options are drawn at random from the N bands whose closest track is nearest in popularity. */
export const DISTRACTOR_CANDIDATES = 8;

/** A preview URL is refreshed when it has less than this much time left. */
export const PREVIEW_REFRESH_MARGIN_MS = 2 * 60_000;
