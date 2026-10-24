// Illustrative data for screens whose backend does not exist yet (campaigns, bookings). Always shown with a "sample data" notice.
import type { Stand } from "./campaigns/emna-integrations";

export const spendSeries = [
  { week: 1, spend: 1800 }, { week: 2, spend: 4200 }, { week: 3, spend: 7900 },
  { week: 4, spend: 11200 }, { week: 5, spend: 14600 }, { week: 6, spend: 18400 },
];

export const campaigns = [
  { id: "c1", name: "Rentrée scolaire", store: "Hypermarché Nord", budget: 24000, status: "live", from: "2 sept.", to: "30 sept." },
  { id: "c2", name: "Lancement boissons", store: "Centre Sfax", budget: 12500, status: "pending", from: "14 oct.", to: "27 oct." },
  { id: "c3", name: "Été gourmand", store: "Hypermarché Sud", budget: 31800, status: "done", from: "1 juil.", to: "31 août" },
] as const;

/**
 * Stands of the marketplace (étudiant 1) until it ships: Campaigns reads them through StandDirectory
 * (src/lib/campaigns/marketplace.ts). Shown with an "exemple" notice.
 */
export const sampleStands: Stand[] = [
  { id: "stand-tunis-1", hypermarketId: "sample-hm-1", storeName: "Hypermarché Tunis City", name: "Allée centrale, entrée principale", city: "Tunis", location: { lat: 36.8442, lng: 10.2723 }, surfaceM2: 12, allowedTypes: ["degustation", "animation", "lancement_produit"], prices: { perDay: 180, perWeek: 1050, perCampaign: null }, rating: 4.6, photoUrl: null, view3dUrl: null },
  { id: "stand-tunis-2", hypermarketId: "sample-hm-1", storeName: "Hypermarché Tunis City", name: "Rayon boissons, tête de gondole", city: "Tunis", location: { lat: 36.8445, lng: 10.2719 }, surfaceM2: 6, allowedTypes: ["degustation", "vente_directe"], prices: { perDay: 95, perWeek: 560, perCampaign: 1900 }, rating: 4.1, photoUrl: null, view3dUrl: null },
  { id: "stand-lac-1", hypermarketId: "sample-hm-2", storeName: "Centre Les Berges du Lac", name: "Galerie marchande, îlot sud", city: "Tunis", location: { lat: 36.8371, lng: 10.2425 }, surfaceM2: 20, allowedTypes: ["animation", "lancement_produit", "street_marketing"], prices: { perDay: 320, perWeek: 1900, perCampaign: 6000 }, rating: 4.8, photoUrl: null, view3dUrl: null },
  { id: "stand-ariana-1", hypermarketId: "sample-hm-3", storeName: "Hypermarché Ariana", name: "Parvis extérieur", city: "Ariana", location: { lat: 36.8665, lng: 10.1647 }, surfaceM2: 30, allowedTypes: ["street_marketing", "animation"], prices: { perDay: 150, perWeek: null, perCampaign: 2500 }, rating: 3.9, photoUrl: null, view3dUrl: null },
  { id: "stand-sousse-1", hypermarketId: "sample-hm-4", storeName: "Hypermarché Sousse Centre", name: "Rayon frais, îlot dégustation", city: "Sousse", location: { lat: 35.8256, lng: 10.6084 }, surfaceM2: 8, allowedTypes: ["degustation", "vente_directe"], prices: { perDay: 110, perWeek: 650, perCampaign: null }, rating: 4.3, photoUrl: null, view3dUrl: null },
  { id: "stand-sfax-1", hypermarketId: "sample-hm-5", storeName: "Centre commercial Sfax", name: "Hall d'entrée", city: "Sfax", location: { lat: 34.7406, lng: 10.7603 }, surfaceM2: 15, allowedTypes: ["lancement_produit", "animation", "vente_directe"], prices: { perDay: 140, perWeek: 820, perCampaign: 3200 }, rating: null, photoUrl: null, view3dUrl: null },
  { id: "stand-sfax-2", hypermarketId: "sample-hm-5", storeName: "Centre commercial Sfax", name: "Rayon hygiène, fin d'allée", city: "Sfax", location: { lat: 34.7409, lng: 10.7598 }, surfaceM2: 4, allowedTypes: ["vente_directe", "degustation"], prices: { perDay: 60, perWeek: 350, perCampaign: null }, rating: 3.5, photoUrl: null, view3dUrl: null },
  { id: "stand-nabeul-1", hypermarketId: "sample-hm-6", storeName: "Hypermarché Nabeul", name: "Parking, zone événementielle", city: "Nabeul", location: { lat: 36.4561, lng: 10.7376 }, surfaceM2: 50, allowedTypes: ["street_marketing", "animation", "lancement_produit"], prices: { perDay: null, perWeek: 1400, perCampaign: 4200 }, rating: 4.5, photoUrl: null, view3dUrl: null },
];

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
