import { describe, expect, it } from "vitest";
import { toDay } from "../teams/days";
import { MAX_WEEKS, spendByCategory, weekOf, weeklyCumulative } from "./charts";

const row = (spentOn: string, amount: number, category: "espaces" | "materiel" = "espaces") => ({ spentOn: toDay(spentOn), amount, category });

describe("weekOf", () => {
  it("returns the Monday", () => {
    expect(weekOf(toDay("2026-10-23"))).toEqual(toDay("2026-10-19")); // a Friday
    expect(weekOf(toDay("2026-10-19"))).toEqual(toDay("2026-10-19"));
    expect(weekOf(toDay("2026-10-25"))).toEqual(toDay("2026-10-19")); // a Sunday
  });
});

describe("weeklyCumulative", () => {
  it("is empty without expenses", () => {
    expect(weeklyCumulative([], toDay("2026-10-23"))).toEqual([]);
  });

  it("runs the total up to today's week, empty weeks included", () => {
    const rows = [row("2026-10-06", 100.1), row("2026-10-07", 0.2), row("2026-10-21", 50)];
    expect(weeklyCumulative(rows, toDay("2026-10-23"))).toEqual([
      { week: "2026-10-05", total: 100.3 },
      { week: "2026-10-12", total: 100.3 },
      { week: "2026-10-19", total: 150.3 },
    ]);
  });

  it("keeps the last weeks only, with older spend still in the total", () => {
    const points = weeklyCumulative([row("2025-01-06", 10)], toDay("2026-10-23"));
    expect(points).toHaveLength(MAX_WEEKS);
    expect(points[0].total).toBe(10);
  });
});

describe("spendByCategory", () => {
  it("lists every category in the fixed order", () => {
    const out = spendByCategory([row("2026-10-06", 5, "materiel"), row("2026-10-07", 2, "materiel")]);
    expect(out.map((c) => c.category)).toEqual(["espaces", "promoteurs", "materiel", "logistique", "autre"]);
    expect(out[2].spent).toBe(7);
    expect(out[0].spent).toBe(0);
  });
});
