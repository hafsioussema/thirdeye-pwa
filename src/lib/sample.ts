// Illustrative data for screens whose backend does not exist yet. Always shown with a "sample data" notice.
export const spendSeries = [
  { week: 1, spend: 1800 }, { week: 2, spend: 4200 }, { week: 3, spend: 7900 },
  { week: 4, spend: 11200 }, { week: 5, spend: 14600 }, { week: 6, spend: 18400 },
];

export const campaigns = [
  { id: "c1", name: "Rentrée scolaire", store: "Hypermarché Nord", budget: 24000, status: "live", from: "2 sept.", to: "30 sept." },
  { id: "c2", name: "Lancement boissons", store: "Centre Sfax", budget: 12500, status: "pending", from: "14 oct.", to: "27 oct." },
  { id: "c3", name: "Été gourmand", store: "Hypermarché Sud", budget: 31800, status: "done", from: "1 juil.", to: "31 août" },
] as const;

/** Daily rate per promoter level (étudiant 3) until it ships, in TND. Shown with an "exemple" notice. */
export const samplePromoterRates = { debutant: 45, confirme: 60, senior: 80 } as const;
