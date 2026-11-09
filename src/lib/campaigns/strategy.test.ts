import { describe, expect, it } from "vitest";
import { governorateOf } from "./governorates";
import { keepPlans, type PlanLimits } from "./strategy";
import type { StrategyOutput } from "./strategy-schema";
import { tunisiaEvents } from "./tunisia-calendar";
import { withTaxes } from "./types";

const events = tunisiaEvents("2027-01-01", "2027-06-30", ["sousse", "sfax"]);
const limits: PlanLimits = {
  from: "2027-01-01",
  to: "2027-06-30",
  today: "2027-01-01",
  governorates: ["sousse", "sfax"],
  budget: 20_000,
  rate: 45,
  pool: 10,
  standPrices: new Map([["sousse", 100]]),
  events,
};
const plan = (over: Partial<StrategyOutput["campagnes"][number]> = {}): StrategyOutput["campagnes"][number] => ({
  titre: "Dégustation avant le Ramadan",
  type: "degustation",
  gouvernorat: "sousse",
  debut: "2027-01-28",
  fin: "2027-02-06",
  budget: 3000,
  promoteurs: 2,
  prixStandParJour: 0,
  evenement: "2027-avant-ramadan",
  pourquoi: "Les familles font les courses du mois — juste avant.",
  resultatAttendu: "Environ 800 dégustations.",
  ...over,
});
const out = (...campagnes: StrategyOutput["campagnes"]): StrategyOutput => ({
  strategie: { resume: "", cible: "", positionnement: "", messagesCles: [], pourquoiLaZone: "", conseils: [] },
  campagnes,
});

describe("keepPlans", () => {
  it("costs promoters from the rate and the stand from the marketplace price, after tax", () => {
    const [kept] = keepPlans(out(plan()), limits);
    expect(kept.promotersCost).toBe(2 * 10 * 45);
    expect(kept.standsCost).toBe(withTaxes(100 * 10));
    expect(kept.standSource).toBe("platform");
    expect(kept.budget).toBe(3000);
    expect(kept.event?.id).toBe("2027-avant-ramadan");
    expect(kept.rationale).not.toMatch(/[—–]/);
  });

  it("uses the AI's bounded stand estimate where the marketplace has no offer", () => {
    const [kept] = keepPlans(out(plan({ gouvernorat: "sfax", prixStandParJour: 99_999 })), { ...limits, budget: 100_000 });
    expect(kept.standSource).toBe("ai");
    expect(kept.standsCost).toBe(withTaxes(3000 * 10));
  });

  it("raises a budget below its own costs, rounded up to the dinar", () => {
    const [kept] = keepPlans(out(plan({ budget: 10 })), limits);
    expect(kept.budget).toBe(Math.ceil(2 * 10 * 45 + withTaxes(1000)));
  });

  it("accepts the governorate's name and drops any outside the zone", () => {
    const kept = keepPlans(out(plan({ gouvernorat: "Sousse" }), plan({ gouvernorat: "tunis", debut: "2027-03-01", fin: "2027-03-05" })), limits);
    expect(kept.map((k) => k.governorate)).toEqual(["sousse"]);
  });

  it("keeps dates inside the period, never before today, and at most 31 days", () => {
    const kept = keepPlans(out(plan({ debut: "2026-12-01", fin: "2027-12-31" })), { ...limits, today: "2027-01-10" });
    expect(kept[0].startsAt).toBe("2027-01-10");
    expect(kept[0].endsAt).toBe("2027-02-09");
  });

  it("drops plans with unreal or reversed dates", () => {
    expect(keepPlans(out(plan({ debut: "2027-02-30" }), plan({ debut: "2027-03-10", fin: "2027-03-01" })), limits)).toEqual([]);
  });

  it("never plans more promoters than exist", () => {
    expect(keepPlans(out(plan({ promoteurs: 400 })), { ...limits, pool: 3 })[0].promoters).toBe(3);
  });

  it("stops at the total budget: later plans are dropped, never squeezed", () => {
    const kept = keepPlans(
      out(plan({ budget: 12_000 }), plan({ budget: 9_000, debut: "2027-03-01", fin: "2027-03-05" }), plan({ budget: 5_000, debut: "2027-04-01", fin: "2027-04-03" })),
      limits,
    );
    expect(kept.map((k) => k.budget)).toEqual([12_000, 5_000]);
  });

  it("keeps an event only when it is in the calendar, and the same campaign once", () => {
    const kept = keepPlans(out(plan({ evenement: "invented" }), plan()), limits);
    expect(kept).toHaveLength(1);
    expect(kept[0].event).toBeNull();
  });
});

describe("governorateOf", () => {
  it("places a store's city in its governorate, accents and case ignored", () => {
    expect(governorateOf("Hammamet Nord")).toBe("nabeul");
    expect(governorateOf("BÉJA")).toBe("beja");
    expect(governorateOf("Menzel Bourguiba")).toBe("bizerte");
    expect(governorateOf("Djerba Midoun")).toBe("medenine");
    expect(governorateOf("Paris")).toBeNull();
  });
});

describe("tunisiaEvents", () => {
  it("lists the feasts of the period in date order, and seasons only where they apply", () => {
    const ids = tunisiaEvents("2027-02-01", "2027-03-31", ["kasserine"]).map((e) => e.id);
    expect(ids).toContain("2027-ramadan");
    expect(ids).toContain("2027-aid-fitr");
    expect(tunisiaEvents("2027-07-01", "2027-07-31", ["kasserine"]).map((e) => e.id)).not.toContain("2027-ete-cote");
    expect(tunisiaEvents("2027-07-01", "2027-07-31", ["sousse"]).map((e) => e.id)).toContain("2027-ete-cote");
  });
});
