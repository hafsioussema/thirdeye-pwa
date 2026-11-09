import { describe, expect, it } from "vitest";
import { keepIdeas } from "./ideas";

// The brand's own equipment: owned, so free for the campaign, and limited to what it has.
const catalogue = [
  { id: "rollup:kakémono", label: "Kakémono", unitPrice: 0, available: 3 },
  { id: "fridge:réfrigérateur", label: "Réfrigérateur", unitPrice: 0, available: 1 },
];
const limits = { catalogue, rate: 45, days: 7, budget: 5000, type: "degustation" as const, maxPromoters: 50 };
const idea = (over: Record<string, unknown> = {}) => ({
  titre: "Dégustation en galerie",
  description: "Les promoteurs font goûter — et vendent.",
  promoteurs: 2,
  logistique: [{ article: "rollup:kakémono", quantite: 2 }],
  ...over,
});

describe("keepIdeas", () => {
  it("recomputes the cost from the rate (the brand's equipment is free)", () => {
    const [kept] = keepIdeas({ idees: [idea()] }, limits);
    expect(kept.estimatedCost).toBe(2 * 7 * 45);
    expect(kept.logistics).toEqual([{ itemId: "rollup:kakémono", label: "Kakémono", unitPrice: 0, quantity: 2 }]);
  });

  it("always keeps the mission type asked for", () => {
    const kept = keepIdeas({ idees: [idea(), idea({ titre: "Autre idée" })] }, { ...limits, type: "street_marketing" });
    expect(kept.map((k) => k.type)).toEqual(["street_marketing", "street_marketing"]);
  });

  it("drops equipment the brand doesn't have or repeats, and never asks for more pieces than it has", () => {
    const [kept] = keepIdeas(
      { idees: [idea({ logistique: [{ article: "drone", quantite: 1 }, { article: "rollup:kakémono", quantite: 9 }, { article: "rollup:kakémono", quantite: 1 }, { article: "fridge:réfrigérateur", quantite: 0 }] })] },
      limits,
    );
    expect(kept.logistics).toEqual([
      { itemId: "rollup:kakémono", label: "Kakémono", unitPrice: 0, quantity: 3 },
      { itemId: "fridge:réfrigérateur", label: "Réfrigérateur", unitPrice: 0, quantity: 1 },
    ]);
  });

  it("never proposes more promoters than exist, nor more than 50", () => {
    expect(keepIdeas({ idees: [idea({ promoteurs: 999.4 })] }, { ...limits, rate: 1, days: 1 })[0].promoters).toBe(50);
    expect(keepIdeas({ idees: [idea({ promoteurs: 8 })] }, { ...limits, maxPromoters: 3 })[0].promoters).toBe(3);
    expect(keepIdeas({ idees: [idea({ promoteurs: 4 })] }, { ...limits, maxPromoters: 0 })[0].promoters).toBe(0);
  });

  it("drops ideas over the budget", () => {
    expect(keepIdeas({ idees: [idea({ promoteurs: 10 })] }, { ...limits, days: 30, budget: 1000 })).toEqual([]);
  });

  it("cleans the text for the screen (no long dashes)", () => {
    const [kept] = keepIdeas({ idees: [idea()] }, limits);
    expect(kept.description).toBe("Les promoteurs font goûter, et vendent.");
  });
});
