// Shared by the model, the schemas and client components: no server-only imports here.

/** The kinds of field mission a campaign runs. A fixed list for now; it can become a collection later. */
export const CAMPAIGN_TYPES = ['degustation', 'vente_directe', 'animation', 'lancement_produit', 'street_marketing'] as const;
export type CampaignType = (typeof CAMPAIGN_TYPES)[number];

export const CAMPAIGN_STATUSES = ['draft', 'planned', 'active', 'finished', 'archived'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];
