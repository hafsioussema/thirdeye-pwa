import { describe, expect, it } from "vitest";
import { estimateByCategory } from "./types";

const needs = (count: number, logistics: { unitPrice: number; quantity: number }[] = []) => ({
  promoters: { count, level: null },
  logistics: logistics.map((l, i) => ({ itemId: `i${i}`, label: `Item ${i}`, ...l })),
});

describe("estimateByCategory", () => {
  it("adds the stands, promoters x days x rate and the equipment", () => {
    const e = estimateByCategory({ standPrices: [540, 420.5], needs: needs(3, [{ unitPrice: 0, quantity: 4 }, { unitPrice: 85, quantity: 2 }]), days: 7, dailyRate: 45 });
    expect(e).toEqual({ espaces: 960.5, promoteurs: 3 * 7 * 45, materiel: 170, logistique: null, autre: null });
  });

  it("leaves a category not estimated when nothing is planned for it", () => {
    expect(estimateByCategory({ standPrices: [], needs: needs(0), days: 7, dailyRate: 45 })).toEqual({
      espaces: null, promoteurs: null, materiel: null, logistique: null, autre: null,
    });
    expect(estimateByCategory({ standPrices: [100], needs: null, days: 7, dailyRate: 45 }).promoteurs).toBeNull();
  });

  it("counts owned equipment at 0, as planned but free", () => {
    expect(estimateByCategory({ standPrices: [], needs: needs(0, [{ unitPrice: 0, quantity: 5 }]), days: 3, dailyRate: 45 }).materiel).toBe(0);
  });
});
