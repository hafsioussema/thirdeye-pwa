import { describe, expect, it } from "vitest";
import { keepIdeas } from "./ideas";

const catalogue = [{ id: "kakemono", label: "Kakémono", unitPrice: 85 }, { id: "tente", label: "Tente", unitPrice: 300 }];
const idea = (over: Record<string, unknown> = {}) => ({
  titre: "Dégustation en galerie",
  type: "degustation" as const,
  description: "Les promoteurs font goûter — et vendent.",
  promoteurs: 2,
  logistique: [{ article: "kakemono", quantite: 2 }],
  ...over,
});

describe("keepIdeas", () => {
  it("recomputes the cost from the catalogue and the rate", () => {
    const [kept] = keepIdeas({ idees: [idea()] }, catalogue, 45, 7, 5000);
    expect(kept.estimatedCost).toBe(2 * 7 * 45 + 2 * 85);
    expect(kept.logistics).toEqual([{ itemId: "kakemono", label: "Kakémono", unitPrice: 85, quantity: 2 }]);
  });

  it("drops unknown or repeated items and bounds the numbers", () => {
    const [kept] = keepIdeas(
      { idees: [idea({ promoteurs: 999.4, logistique: [{ article: "drone", quantite: 1 }, { article: "tente", quantite: 0 }, { article: "tente", quantite: 3 }] })] },
      catalogue, 1, 1, 1_000_000,
    );
    expect(kept.promoters).toBe(50);
    expect(kept.logistics).toEqual([{ itemId: "tente", label: "Tente", unitPrice: 300, quantity: 1 }]);
  });

  it("drops ideas over the budget", () => {
    expect(keepIdeas({ idees: [idea({ promoteurs: 10 })] }, catalogue, 45, 30, 1000)).toEqual([]);
  });

  it("cleans the text for the screen (no long dashes)", () => {
    const [kept] = keepIdeas({ idees: [idea()] }, catalogue, 45, 7, 5000);
    expect(kept.description).toBe("Les promoteurs font goûter, et vendent.");
  });
});
