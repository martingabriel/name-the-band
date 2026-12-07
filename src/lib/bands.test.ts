import { describe, expect, it } from "vitest";
import seed from "../data/metalcore-bands.json";
import { BANDS, REMOVED_BANDS } from "./bands";

describe("band list", () => {
  it("is the metalcore seed list without the removed bands", () => {
    expect(seed.bands).toHaveLength(92);
    expect(BANDS).toHaveLength(92 - REMOVED_BANDS.size);
    const names = BANDS.map((b) => b.name);
    for (const removed of ["Halestorm", "Jutes", "Black Tide"]) {
      expect(names).not.toContain(removed);
    }
    expect(names).toContain("Architects");
  });
});
