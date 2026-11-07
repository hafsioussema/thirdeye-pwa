import { listAssets } from '../logistics/assets';
import { listOrders } from '../logistics/orders';
import { costsForCampaign } from '../logistics/public';
import { samplePromoterRates } from '../sample';
import { promoterCostsForCampaign, salesForCampaign, staffingForCampaign } from '../teams/campaign-figures';
import { promoterCount } from '../teams/public';
import type { LogisticsCatalog, LogisticsCosts, LogisticsOrders, PromoterCosts, PromoterPool, PromoterRates, PromoterStaffing, SalesReports } from './emna-integrations';

// Where Campaigns binds the other modules, through their functions only (never their models): the logistics module
// (module 5, Saif) for the brand's equipment and the real costs of its campaigns, the team module for promoters (the
// marketplace is in marketplace.ts). Promoter rates are still sample data; when that module ships, point the binding
// at it, set PROMOTER_RATES_IS_SAMPLE to false and delete its sample in src/lib/sample.ts.

export const promoterRates: PromoterRates = {
  async dailyRate(level) {
    return samplePromoterRates[level ?? 'debutant'];
  },
};

/**
 * BF-09, "promoteurs" category: what each promoter on the campaign has cost so far (days worked up to today, priced
 * with the pay of the job offer their mission comes from): see promoterCostsForCampaign in
 * src/lib/teams/campaign-figures.ts. Only missions tied to the campaign count; [] for another company's campaign.
 */
export const promoterCosts: PromoterCosts = {
  forCampaign: promoterCostsForCampaign,
};

/**
 * "3 promoteurs affectés sur 4 prévus": distinct promoters with a planned or running mission on the campaign, against
 * its needs. See staffingForCampaign in src/lib/teams/campaign-figures.ts.
 */
export const promoterStaffing: PromoterStaffing = {
  forCampaign: staffingForCampaign,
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

/**
 * The campaign's logistics orders, read through the module's listOrders service (its latest 200, filtered here; to be
 * replaced by a dedicated public function if the module adds one). New orders are prepared in the logistics module:
 * `?campaign=` pre-selects the campaign once that page reads it (asked to Saif).
 */
export const logisticsOrders: LogisticsOrders = {
  async forCampaign(company, campaignId) {
    const orders = (await listOrders(company)).filter((o) => o.campaignId === campaignId);
    return orders
      .map((o) => ({
        id: o.id,
        number: o.number,
        kind: o.kind,
        status: o.status,
        site: o.site.name,
        from: o.from,
        to: o.to,
        cost: o.costCents === null ? null : o.costCents / 100,
        path: `/app/logistique/commandes/${o.id}`,
      }))
      .sort((a, b) => a.from.localeCompare(b.from));
  },
  newOrderPath: (campaignId) => `/app/logistique/commandes?campaign=${encodeURIComponent(campaignId)}`,
};

/** Show the "exemple" notice on the team while the rates are sample data. */
export const PROMOTER_RATES_IS_SAMPLE = true;

/**
 * BF-29: the field results of a campaign, added up by the team module over its promoters' day reports (units sold,
 * shoppers spoken to, samples given): see salesForCampaign in src/lib/teams/campaign-figures.ts. Units, not money: the
 * ROI prices them with the campaign's unitValue. Only missions tied to the campaign count; null when nothing is reported
 * yet or the campaign is not the company's.
 */
export const salesReports: SalesReports = {
  async forCampaign(company, campaignId) {
    const sales = await salesForCampaign(company, campaignId);
    if (!sales) return null;
    return { units: sales.units, contacts: sales.contacts, samples: sales.samples, days: sales.reports, reportedUntil: sales.reportedUntil };
  },
};

/** Show the "exemple" notice on the ROI card while the results are sample data. */
export const SALES_REPORTS_IS_SAMPLE = false;
