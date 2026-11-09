import { describe, expect, it } from "vitest";
import { computeTunisianTaxes, estimateByCategory, estimateWithTaxes, withTaxes } from "./types";

describe("withTaxes", () => {
  it("is the HT price plus 19 % VAT plus the 1 TND stamp, in millimes", () => {
    expect(withTaxes(1000)).toBe(1191);
    expect(withTaxes(333.333)).toBe(397.666); // 333.333 + 63.333 + 1
  });
  it("is exactly what the contract and the invoice carry", () => {
    for (const ht of [1, 99.99, 540, 1234.567]) expect(withTaxes(ht)).toBe(computeTunisianTaxes(ht).ttc);
  });
});

describe("estimateWithTaxes", () => {
  const prices = { perDay: 100, perWeek: 500, perCampaign: null };
  it("is the cheapest HT option for the period, after tax", () => {
    expect(estimateWithTaxes(prices, "2026-11-01", "2026-11-03")).toBe(withTaxes(300)); // 3 days
    expect(estimateWithTaxes(prices, "2026-11-01", "2026-11-07")).toBe(withTaxes(500)); // a week beats 7 days
  });
  it("is null when the stand proposes no price", () => {
    expect(estimateWithTaxes({ perDay: null, perWeek: null, perCampaign: null }, "2026-11-01", "2026-11-03")).toBeNull();
  });
});

describe("estimateByCategory", () => {
  it("sums the stand prices it is given (the caller passes them TTC)", () => {
    const e = estimateByCategory({ standPrices: [withTaxes(1000), withTaxes(500)], needs: null, days: 3, dailyRate: 50 });
    expect(e.espaces).toBe(1191 + 596);
  });
});
