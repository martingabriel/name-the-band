import { describe, expect, it } from "vitest";
import list from "../../data/instrumental-songs.json";
import { isInstrumental } from "./instrumental";

describe("isInstrumental", () => {
  it("recognizes labelled instrumental versions", () => {
    expect(isInstrumental({ bandId: 1, title: "Sugar (Instrumental)", albumTitle: "X" })).toBe(
      true,
    );
    expect(isInstrumental({ bandId: 1, title: "Unaware", albumTitle: "Arms Instrumentals" })).toBe(
      true,
    );
    expect(isInstrumental({ bandId: 1, title: "Sugar", albumTitle: "Even In Arcadia" })).toBe(
      false,
    );
  });

  it("recognizes every song on the generated list, in any release", () => {
    for (const song of list.songs as { bandId: number; title: string }[]) {
      expect(isInstrumental({ ...song, albumTitle: "" })).toBe(true);
      expect(isInstrumental({ ...song, title: `${song.title} (Live)`, albumTitle: "" })).toBe(true);
      // Same title by another band is a different song.
      expect(isInstrumental({ ...song, bandId: -1, albumTitle: "" })).toBe(false);
    }
  });
});
