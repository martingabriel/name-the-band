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
