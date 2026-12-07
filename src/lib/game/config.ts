export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export interface DifficultySettings {
  label: string;
  /** Length of the snippet the player hears. */
  clipMs: number;
  /** Replays allowed after the automatic first play. */
  maxReplays: number;
}

/** Every round auto-plays the clip once; the player may then replay it `maxReplays` times. */
export const DIFFICULTY_SETTINGS: Record<Difficulty, DifficultySettings> = {
  easy: { label: "Easy", clipMs: 3_000, maxReplays: 3 },
  medium: { label: "Medium", clipMs: 2_000, maxReplays: 2 },
  hard: { label: "Hard", clipMs: 1_000, maxReplays: 1 },
};

export const TOTAL_ROUNDS = 10;
export const OPTIONS_PER_ROUND = 5;

/** Deezer previews are 30 s long; clips never start in the first or last 2 s. */
export const PREVIEW_MS = 30_000;
export const EDGE_MARGIN_MS = 2_000;

/** After answering, this much of the song plays from where the clip started. */
export const REVEAL_MS = 5_000;

/** The correct song is one of the band's N most popular tracks, so it is guessable. */
export const CORRECT_POOL_SIZE = 10;
/** Wrong options are drawn at random from the N bands whose closest track is nearest in popularity. */
export const DISTRACTOR_CANDIDATES = 8;

/** A preview URL is refreshed when it has less than this much time left. */
export const PREVIEW_REFRESH_MARGIN_MS = 2 * 60_000;
