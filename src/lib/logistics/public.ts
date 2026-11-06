import { Types } from 'mongoose';
import { Asset } from '@/models/Asset';
import type { AssetCategory } from './schemas';

// What the logistics module (module 5) offers other modules. Other modules call these functions, never the logistics
// models: the way equipment is stored can change without breaking them.

/** One kind of piece in a brand's fleet: same category and same name (case and spaces ignored). */
export type FleetKind = { key: string; category: AssetCategory; name: string; inWorkingOrder: number };

/** A stable key per kind of piece, the same across requests. */
const kindKey = (category: string, name: string) => `${category}:${name.trim().replace(/\s+/g, ' ').toLowerCase()}`;

/**
 * A brand's equipment, one entry per kind of piece, with how many are in working order: not retired, not lost or in
 * maintenance, not damaged. Sorted by name (French order).
 */
export async function fleetForBrand(companyId: string): Promise<FleetKind[]> {
  const pieces = await Asset.find(
    { companyId: new Types.ObjectId(companyId), retiredAt: null, status: { $nin: ['lost', 'maintenance'] }, condition: { $ne: 'damaged' } },
    { name: 1, category: 1 },
  ).lean();
  const kinds = new Map<string, FleetKind>();
  for (const p of pieces) {
    const key = kindKey(p.category, p.name);
    const kind = kinds.get(key) ?? { key, category: p.category, name: p.name.trim(), inWorkingOrder: 0 };
    kind.inWorkingOrder++;
    kinds.set(key, kind);
  }
  return [...kinds.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}
