import { describe, expect, it } from "vitest";
import { formatDuration } from "./format";

describe("formatDuration", () => {
  it.each([
    [0, "0.0 s"],
    [2_449, "2.4 s"],
    [2_450, "2.5 s"],
    [59_940, "59.9 s"],
    [59_960, "1:00.0"],
    [65_300, "1:05.3"],
    [754_000, "12:34.0"],
    [-5, "0.0 s"],
  ])("%i ms → %s", (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});
