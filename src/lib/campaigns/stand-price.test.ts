import { describe, expect, it } from "vitest";
import { dayCount, estimatePrice, needsCost } from "./types";

describe("dayCount", () => {
  it("counts both ends", () => {
    expect(dayCount("2026-10-01", "2026-10-01")).toBe(1);
    expect(dayCount("2026-10-01", "2026-10-07")).toBe(7);
  });
});

describe("estimatePrice", () => {
  const prices = { perDay: 100, perWeek: 600, perCampaign: 1500 };

  it("takes the cheapest way to pay the period", () => {
    expect(estimatePrice(prices, "2026-10-01", "2026-10-03")).toBe(300); // 3 days
    expect(estimatePrice(prices, "2026-10-01", "2026-10-07")).toBe(600); // a week beats 7 days
    expect(estimatePrice(prices, "2026-10-01", "2026-10-31")).toBe(1500); // the campaign price beats 5 weeks
  });

  it("counts a started week as a full one", () => {
    expect(estimatePrice({ perDay: null, perWeek: 600, perCampaign: null }, "2026-10-01", "2026-10-08")).toBe(1200);
  });

  it("is null when the stand has no price", () => {
    expect(estimatePrice({ perDay: null, perWeek: null, perCampaign: null }, "2026-10-01", "2026-10-02")).toBeNull();
  });

  it("sums in millimes", () => {
    expect(estimatePrice({ perDay: 0.1, perWeek: null, perCampaign: null }, "2026-10-01", "2026-10-03")).toBe(0.3);
  });
});

describe("needsCost", () => {
  it("prices promoters per day and logistics once", () => {
    const needs = { promoters: { count: 3, level: null }, logistics: [{ itemId: "a", label: "A", unitPrice: 85.5, quantity: 2 }, { itemId: "b", label: "B", unitPrice: 0.1, quantity: 3 }] };
    expect(needsCost(needs, 10, 45)).toEqual({ promoters: 1350, logistics: 171.3 });
  });

  it("is zero without needs", () => {
    expect(needsCost({ promoters: { count: 0, level: null }, logistics: [] }, 30, 60)).toEqual({ promoters: 0, logistics: 0 });
  });
});
