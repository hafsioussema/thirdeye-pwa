import { describe, expect, it } from "vitest";
import { isAheadOfPace, timeProgress } from "./types";

describe("timeProgress", () => {
  it("counts days inclusively", () => {
    expect(timeProgress("2026-10-01", "2026-10-10", "2026-10-01")).toMatchObject({ day: 1, total: 10, percent: 10 });
    expect(timeProgress("2026-10-01", "2026-10-10", "2026-10-10")).toMatchObject({ day: 10, total: 10, percent: 100 });
  });

  it("is day 0 before the start and says when it starts", () => {
    expect(timeProgress("2026-10-05", "2026-10-10", "2026-10-02")).toEqual({ day: 0, total: 6, percent: 0, startsIn: 3 });
  });

  it("stops at the last day once over", () => {
    expect(timeProgress("2026-10-01", "2026-10-10", "2026-11-01")).toMatchObject({ day: 10, percent: 100, startsIn: 0 });
  });
});

describe("isAheadOfPace", () => {
  it("flags spending more than 10 points ahead of the calendar", () => {
    expect(isAheadOfPace(60, 50)).toBe(false);
    expect(isAheadOfPace(60.1, 50)).toBe(true);
  });
});
