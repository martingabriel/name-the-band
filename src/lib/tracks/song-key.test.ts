import { describe, expect, it } from "vitest";
import { displayTitle, isMarkedCover, normalizeTitle } from "./song-key";

describe("displayTitle", () => {
  it.each([
    ["Gotta Get Away (2008 Remaster)", "Gotta Get Away"],
    ["Missing (Remastered 2023)", "Missing"],
    ["Two As One (Album Version Explicit)", "Two As One"],
    ["Here (In Your Arms) (Radio Edit)", "Here (In Your Arms)"],
    ["Let Go (2016 Remastered) (2016 Remastered)", "Let Go"],
    ["Smooth Criminal - 2026 Remastered", "Smooth Criminal"],
    ["Asthmatic (Edit)", "Asthmatic"],
    ['Ghostbusters (from the "Ghostbusters" Original Motion Picture Soundtrack)', "Ghostbusters"],
    [
      'She\'s Like the Wind (feat. Wendy Fraser) (From "Dirty Dancing" Soundtrack)',
      "She's Like the Wind (feat. Wendy Fraser)",
    ],
    ['Men In Black (From "Men In Black" Soundtrack)', "Men In Black"],
    ["Common People (Full Length Version)", "Common People"],
  ])("takes release notes off %s", (title, expected) => {
    expect(displayTitle(title)).toBe(expected);
  });

  it.each([
    "My Own Summer (Shove It)",
    "Rollin' (Air Raid Vehicle)",
    "Change the World (2006 Remaster; Warriors EP Version)",
    "Album",
    "(Untitled)",
    "Live (Album Version)".replace(" (Album Version)", ""),
    "The Original",
    "Song (Live)",
  ])("keeps %s as it is", (title) => {
    expect(displayTitle(title)).toBe(title);
  });

  it("leaves the song identity unchanged", () => {
    expect(normalizeTitle(displayTitle("Stop (Album Version)"))).toBe(normalizeTitle("Stop"));
  });
});

describe("isMarkedCover", () => {
  it("finds tracks marked as covers, not titles that merely contain the word", () => {
    expect(isMarkedCover("Re-Education (Through Labor) (Rise Against Cover)")).toBe(true);
    expect(isMarkedCover("Paint It Black (Cover)")).toBe(true);
    expect(isMarkedCover("Undercover Agents")).toBe(false);
    expect(isMarkedCover("Covered in Cowardice")).toBe(false);
    expect(isMarkedCover("Cover Me (Live)")).toBe(false);
  });
});
