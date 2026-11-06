import { Types } from 'mongoose';
import { Asset } from '@/models/Asset';
import { samplePromoterRates } from '../sample';
import type { LogisticsCatalog, PromoterRates } from './emna-integrations';

// Where Campaigns binds étudiant 3's promoter rates and étudiant 5's logistics (the marketplace is in marketplace.ts).
// Logistics: the brand's own equipment from the logistics module (Asset). Promoter rates: still sample data; when that
// module ships, point the binding at it, set PROMOTER_RATES_IS_SAMPLE to false and delete its sample in src/lib/sample.ts.

export const promoterRates: PromoterRates = {
  async dailyRate(level) {
    return samplePromoterRates[level ?? 'debutant'];
  },
};

/** One key per kind of piece: same category and same name (case and spaces ignored). Stable across requests. */
const itemIdOf = (category: string, name: string) => `${category}:${name.trim().replace(/\s+/g, ' ').toLowerCase()}`;

/**
 * The brand's own equipment (logistics module), one item per kind of piece with how many it has in working order:
 * not retired, not lost or in maintenance, not damaged. It already owns them, so they cost nothing to the campaign
 * (unitPrice 0); moving them is costed by the logistics module's tours.
 */
export const logisticsCatalog: LogisticsCatalog = {
  async items(company) {
    const pieces = await Asset.find(
      { companyId: new Types.ObjectId(company.id), retiredAt: null, status: { $nin: ['lost', 'maintenance'] }, condition: { $ne: 'damaged' } },
      { name: 1, category: 1 },
    ).lean();
    const kinds = new Map<string, { id: string; label: string; unitPrice: number; available: number }>();
    for (const p of pieces) {
      const id = itemIdOf(p.category, p.name);
      const kind = kinds.get(id) ?? { id, label: p.name.trim(), unitPrice: 0, available: 0 };
      kind.available++;
      kinds.set(id, kind);
    }
    return [...kinds.values()].sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  },
};

/** Show the "exemple" notice on the needs while these are sample data. */
export const PROMOTER_RATES_IS_SAMPLE = true;
export const LOGISTICS_IS_SAMPLE = false;
