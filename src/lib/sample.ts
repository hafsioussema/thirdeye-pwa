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

/** Logistics catalogue (étudiant 5) until it ships, in TND per unit for the campaign. Shown with an "exemple" notice. */
export const sampleLogisticsItems = [
  { id: "kakemono", label: "Kakémono", unitPrice: 85 },
  { id: "table-degustation", label: "Table de dégustation", unitPrice: 120 },
  { id: "refrigerateur", label: "Réfrigérateur vitré", unitPrice: 250 },
  { id: "tente", label: "Tente 3 x 3 m", unitPrice: 300 },
  { id: "sono", label: "Sonorisation", unitPrice: 400 },
  { id: "goodies", label: "Lot de 100 goodies", unitPrice: 150 },
  { id: "transport", label: "Transport aller-retour", unitPrice: 220 },
];
