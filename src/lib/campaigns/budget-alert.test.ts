import { describe, expect, it } from "vitest";
import { alertFor } from "./types";

describe("alertFor", () => {
  it("warns from 80 % by default, over past the budget", () => {
    expect(alertFor(79.9, 100)).toBe("ok");
    expect(alertFor(80, 100)).toBe("warning");
    expect(alertFor(100, 100)).toBe("warning");
    expect(alertFor(100.001, 100)).toBe("over");
  });
  it("warns from the campaign's own threshold, the one set on its Finance envelope", () => {
    expect(alertFor(60, 100, 60)).toBe("warning");
    expect(alertFor(85, 100, 90)).toBe("ok");
    expect(alertFor(100, 100, 100)).toBe("warning");
  });
});
