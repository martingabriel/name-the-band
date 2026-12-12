/**
 * Normalizes a track title so different releases of the same song compare equal:
 * "Doomed (Live)", "Doomed - 2020 Remaster" and "Doomed [feat. X]" all become "doomed".
 */
export function normalizeTitle(title: string): string {
  const base = (stripped: string) =>
    stripped
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const withoutExtras = title
    .replace(/\s*[([][^)\]]*[)\]]/g, "")
    .replace(/\s+[-–—]\s+.*$/, "")
    .replace(/\s+(feat|ft)\.?\s.*$/i, "");
  return base(withoutExtras) || base(title);
}

/** Identifies a song (not a release) across a game: band plus normalized title. */
export function songKey(bandId: number, title: string): string {
  return `${bandId}:${normalizeTitle(title)}`;
}

/** Words that only describe a release, never a song: "(2008 Remaster)", "- Radio Edit". */
const EDITION_WORDS = new Set([
  "remaster",
  "remastered",
  "remasterd",
  "version",
  "album",
  "radio",
  "edit",
  "explicit",
  "clean",
  "single",
  "mono",
  "stereo",
  "lp",
  "deluxe",
  "bonus",
  "track",
  "edition",
  "digital",
  "original",
  "full",
  "length",
]);

/** A note naming the film a song is from: '(From "Dirty Dancing" Soundtrack)'. */
const SOUNDTRACK_NOTE = /\bsoundtrack\b|^from\s+["“]/i;

const isEditionNote = (note: string) => {
  if (SOUNDTRACK_NOTE.test(note)) return true;
  const words = note
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return (
    words.some((w) => EDITION_WORDS.has(w) && w !== "original" && w !== "album") &&
    words.every((w) => EDITION_WORDS.has(w) || /^\d{4}$/.test(w))
  );
};

/**
 * A title as players see it: release notes such as "(2008 Remaster)",
 * "(Album Version Explicit)", " - Radio Edit" or '(From "Ghostbusters"
 * Soundtrack)' removed, everything else kept
 * ("My Own Summer (Shove It)" stays as it is).
 */
export function displayTitle(title: string): string {
  let result = title.trim();
  for (;;) {
    const bracket = /\s*[([]([^()[\]]*)[)\]]$/.exec(result);
    const dash = /\s+[-–—]\s+([^-–—]+)$/.exec(result);
    const match = [bracket, dash].find((m) => m && isEditionNote(m[1]!));
    if (!match || match.index === 0) return result;
    result = result.slice(0, match.index).trimEnd();
  }
}

/**
 * A track marked as another band's song, such as "Re-Education (Through Labor)
 * (Rise Against Cover)". Left out: in a game it would sound like the other band.
 */
export function isMarkedCover(title: string): boolean {
  return /[([][^)\]]*\bcover\b[^)\]]*[)\]]/i.test(title);
}
