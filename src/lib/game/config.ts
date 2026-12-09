export const GENRES = ["metalcore", "pop-punk", "emo", "nu-metal"] as const;
export type Genre = (typeof GENRES)[number];

export const GENRE_LABELS: Record<Genre, string> = {
  metalcore: "Metalcore",
  "pop-punk": "Pop-punk",
  emo: "Emo",
  "nu-metal": "Nu-metal",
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

/**
 * How strongly fame decides which band is the answer: a band's chance is
 * proportional to (Deezer fans) ^ FAME_EXPONENT. 0 would make every band equally
 * likely, 1 proportional to fans. At 0.75 a 10× more famous band is about 5.6×
 * as likely, so famous bands fill most rounds and small ones still come up.
 */
export const FAME_EXPONENT = 0.75;
/** Fan counts below this count as this, so a tiny band is unlikely but never impossible. */
export const MIN_FANS_FOR_WEIGHT = 1_000;

/** The correct song is one of the band's N most popular tracks, so it is guessable. */
export const CORRECT_POOL_SIZE = 10;
/** Wrong options are drawn at random from the N bands whose closest track is nearest in popularity. */
export const DISTRACTOR_CANDIDATES = 8;

/** A preview URL is refreshed when it has less than this much time left. */
export const PREVIEW_REFRESH_MARGIN_MS = 2 * 60_000;
