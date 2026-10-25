import { sampleLogisticsItems, samplePromoterRates } from '../sample';
import type { LogisticsCatalog, PromoterRates } from './emna-integrations';

// Where Campaigns binds étudiant 3's promoter rates and étudiant 5's logistics catalogue (the marketplace is in
// marketplace.ts). Today: sample data. When a module ships, point its binding at it, set its *_IS_SAMPLE to false
// and delete its sample data in src/lib/sample.ts.

export const promoterRates: PromoterRates = {
  async dailyRate(level) {
    return samplePromoterRates[level ?? 'debutant'];
  },
};

export const logisticsCatalog: LogisticsCatalog = {
  async items() {
    return sampleLogisticsItems;
  },
};

/** Show the "exemple" notice on the needs while these are sample data. */
export const PROMOTER_RATES_IS_SAMPLE = true;
export const LOGISTICS_IS_SAMPLE = true;
