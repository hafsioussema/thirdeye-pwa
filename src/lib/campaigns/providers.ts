import { listAssets } from '../logistics/assets';
import { costsForCampaign } from '../logistics/public';
import { samplePromoterRates } from '../sample';
import { promoterCount } from '../teams/public';
import type { LogisticsCatalog, LogisticsCosts, PromoterPool, PromoterRates } from './emna-integrations';

// Where Campaigns binds the other modules, through their functions only (never their models): the logistics module
// (module 5, Saif) for the brand's equipment and the real costs of its campaigns, the team module for promoters (the
// marketplace is in marketplace.ts). Promoter rates are still sample data; when that module ships, point the binding
// at it, set PROMOTER_RATES_IS_SAMPLE to false and delete its sample in src/lib/sample.ts.

export const promoterRates: PromoterRates = {
  async dailyRate(level) {
    return samplePromoterRates[level ?? 'debutant'];
  },
};

export const promoterPool: PromoterPool = {
  size: promoterCount,
};

/** A stable key per kind of piece: same category and same name (case and spaces ignored). */
const kindKey = (category: string, name: string) => `${category}:${name.trim().replace(/\s+/g, ' ').toLowerCase()}`;

/**
 * The brand's own equipment, one item per kind of piece with how many are in working order (not retired, lost, in
 * maintenance or damaged). It already owns them, so they cost nothing to the campaign (unitPrice 0); moving them is
 * costed by the logistics module (logisticsCosts below). Read through the module's listAssets service; to be replaced
 * by a dedicated public function if the module adds one (asked to Saif: fleetForBrand).
 */
export const logisticsCatalog: LogisticsCatalog = {
  async items(company) {
    const pieces = await listAssets(company, { sort: 'name' }, 2000);
    const kinds = new Map<string, { id: string; label: string; unitPrice: number; available: number }>();
    for (const p of pieces) {
      if (p.status === 'lost' || p.status === 'maintenance' || p.condition === 'damaged') continue;
      const id = kindKey(p.category, p.name);
      const kind = kinds.get(id) ?? { id, label: p.name.trim(), unitPrice: 0, available: 0 };
      kind.available++;
      kinds.set(id, kind);
    }
    return [...kinds.values()].sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  },
};

/**
 * The logistics module's real costs for a campaign (finished tours, repairs, losses), each with a stable id: see
 * costsForCampaign in src/lib/logistics/public.ts.
 */
export const logisticsCosts: LogisticsCosts = {
  forCampaign: (company, campaignId) => costsForCampaign(company.id, campaignId),
};

/** Show the "exemple" notice on the needs while these are sample data. */
export const PROMOTER_RATES_IS_SAMPLE = true;
export const LOGISTICS_IS_SAMPLE = false;
