import { fleetForBrand } from '../logistics/public';
import { samplePromoterRates } from '../sample';
import { promoterCount } from '../teams/public';
import type { LogisticsCatalog, PromoterPool, PromoterRates } from './emna-integrations';

// Where Campaigns binds the other modules, through their public functions only (never their models): the logistics
// module (module 5) for the brand's equipment, the team module for promoters (the marketplace is in marketplace.ts).
// Promoter rates are still sample data; when that module ships, point the binding at it, set
// PROMOTER_RATES_IS_SAMPLE to false and delete its sample in src/lib/sample.ts.

export const promoterRates: PromoterRates = {
  async dailyRate(level) {
    return samplePromoterRates[level ?? 'debutant'];
  },
};

export const promoterPool: PromoterPool = {
  size: promoterCount,
};

/**
 * The brand's own equipment, one item per kind of piece with how many are in working order. It already owns them, so
 * they cost nothing to the campaign (unitPrice 0); moving them is costed by the logistics module's tours.
 */
export const logisticsCatalog: LogisticsCatalog = {
  async items(company) {
    return (await fleetForBrand(company.id)).map((k) => ({ id: k.key, label: k.name, unitPrice: 0, available: k.inWorkingOrder }));
  },
};

/** Show the "exemple" notice on the needs while these are sample data. */
export const PROMOTER_RATES_IS_SAMPLE = true;
export const LOGISTICS_IS_SAMPLE = false;
