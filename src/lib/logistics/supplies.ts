import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { Consumable, type ConsumableDoc } from '@/models/Consumable';
import { ConsumableMove, type ConsumableMoveDoc } from '@/models/ConsumableMove';
import { LogisticsPlace } from '@/models/LogisticsPlace';
import { User } from '@/models/User';
import { NOT_FOUND, scopeFor } from './assets';
import type { PlaceKind } from './schemas';
import type { CountView, Supply, SupplyKind, SupplyMove, SupplyMoveType } from './supply-schemas';
import { newEan } from './ean';
import { linkId, verifyLink } from './tokens';

/**
 * Lot 5: consumables (products, samples, flyers, goodies) and their stock in each place. The stock is never stored: it
 * is the sum of the moves, so a move sent twice (its batchId is unique) can never count twice. A site counts its stock
 * from a QR on the stand (`/comptage/<token>`, no account), offline too.
 */

const DAY = 86_400_000;
/** The moves the forecast needs (it looks at 60 days). */
const MOVES_DAYS = 90;
const EAN_TAKEN = () => new HttpError(409, 'Another product already has this barcode', 'EAN_TAKEN');
const isDup = (e: unknown) => (e as { code?: number }).code === 11000;

type Oid = Types.ObjectId;

/** Products + their stock in each place, in two queries. */
async function toSupplies(companyId: Oid, rows: ConsumableDoc[]): Promise<Supply[]> {
  const stock = rows.length
    ? await ConsumableMove.aggregate<{ _id: { c: Oid; p: Oid }; n: number }>([
        { $match: { companyId, consumableId: { $in: rows.map((r) => r._id) } } },
        { $group: { _id: { c: '$consumableId', p: '$placeId' }, n: { $sum: '$delta' } } },
      ])
    : [];
  const places = new Map((await LogisticsPlace.find({ _id: { $in: [...new Set(stock.map((s) => String(s._id.p)))] } }, { name: 1, kind: 1 }).lean()).map((p) => [String(p._id), p]));
  return rows.map((r) => ({
    id: String(r._id),
    name: r.name,
    kind: r.kind,
    ean: r.ean ?? null,
    unitCostCents: r.unitCostCents ?? null,
    minStock: r.minStock ?? null,
    retiredAt: r.retiredAt ? r.retiredAt.toISOString() : null,
    stock: stock
      .filter((s) => String(s._id.c) === String(r._id) && places.has(String(s._id.p)))
      .map((s) => { const p = places.get(String(s._id.p))!; return { place: { id: String(p._id), name: p.name, kind: p.kind as PlaceKind }, quantity: s.n }; })
      .sort((a, b) => a.place.kind.localeCompare(b.place.kind) || a.place.name.localeCompare(b.place.name)),
  }));
}

const toMove = (m: ConsumableMoveDoc): SupplyMove => ({
  supplyId: String(m.consumableId), placeId: String(m.placeId), type: m.type, delta: m.delta, counted: m.counted ?? null,
  orderId: m.orderId ? String(m.orderId) : null, by: m.by ?? '', at: m.at.toISOString(),
});

export async function listSupplies(company: Principal) {
  const { companyId } = scopeFor(company);
  // ponytail: 500 products, 5000 moves of the last 90 days; page them if a brand ever outgrows that on one phone.
  const [rows, moves] = await Promise.all([
    Consumable.find({ companyId }).sort({ retiredAt: 1, name: 1 }).limit(500).lean(),
    ConsumableMove.find({ companyId, at: { $gte: new Date(Date.now() - MOVES_DAYS * DAY) } }).sort({ at: -1 }).limit(5000).lean(),
  ]);
  return { supplies: await toSupplies(companyId, rows), moves: moves.reverse().map(toMove) };
}

async function findSupply(company: Principal, id: string) {
  const row = await Consumable.findOne({ $and: [scopeFor(company), { _id: id }] }).lean();
  if (!row) throw NOT_FOUND();
  return row;
}
const oneSupply = async (company: Principal, id: string) => (await toSupplies(scopeFor(company).companyId, [await findSupply(company, id)]))[0];

/** A new product. Without a barcode of its own, it gets one (an in-house EAN-13, to print on its cartons). */
export async function createSupply(company: Principal, b: { name: string; kind: SupplyKind; ean?: string; unitCostCents?: number; minStock?: number }) {
  for (let attempt = 0; ; attempt++) {
    try {
      const row = await Consumable.create({ ...scopeFor(company), name: b.name, kind: b.kind, ean: b.ean ?? newEan(), unitCostCents: b.unitCostCents ?? null, minStock: b.minStock ?? null });
      audit('logistics.supply_created', { actorId: company.id, supplyId: String(row._id) });
      return oneSupply(company, String(row._id));
    } catch (e) {
      if (!isDup(e)) throw e;
      if (b.ean) throw EAN_TAKEN();
      if (attempt >= 4) throw new HttpError(503, 'Could not make a unique barcode, try again'); // one in 100 billion draws
    }
  }
}

export async function updateSupply(company: Principal, id: string, b: { name?: string; kind?: SupplyKind; ean?: string | null; unitCostCents?: number | null; minStock?: number | null; retired?: boolean }) {
  await findSupply(company, id);
  const { retired, ...fields } = b;
  try {
    await Consumable.updateOne({ $and: [scopeFor(company), { _id: id }] }, { $set: { ...fields, ...(retired !== undefined && { retiredAt: retired ? new Date() : null }) } }, { runValidators: true });
  } catch (e) {
    if (isDup(e)) throw EAN_TAKEN();
    throw e;
  }
  audit('logistics.supply_updated', { actorId: company.id, supplyId: id, fields: Object.keys(b) });
  return oneSupply(company, id);
}

/**
 * Saves moves, each once: a batchId already saved (the same count or reception sent again) is skipped, not an error.
 * `count` moves come with what was seen: their delta is that, less what the stock was at that time. A count older than
 * one already saved for the same product and place is kept for the record, with no effect (the newer one is the truth).
 */
export async function saveMoves(
  companyId: Oid,
  moves: { consumableId: Oid; placeId: Oid; type: SupplyMoveType; quantity: number; batchId: string; by: string; at?: Date; orderId?: Oid | null; note?: string }[],
) {
  const docs = [];
  for (const m of moves) {
    if (await ConsumableMove.exists({ batchId: m.batchId })) continue;
    const at = m.at ?? new Date();
    let delta = m.type === 'out' ? -m.quantity : m.quantity;
    if (m.type === 'count') {
      const where = { companyId, consumableId: m.consumableId, placeId: m.placeId };
      const newer = await ConsumableMove.exists({ ...where, type: 'count', at: { $gt: at } });
      const [before] = await ConsumableMove.aggregate<{ n: number }>([{ $match: { ...where, at: { $lte: at } } }, { $group: { _id: null, n: { $sum: '$delta' } } }]);
      delta = newer ? 0 : m.quantity - (before?.n ?? 0);
    }
    docs.push({ companyId, consumableId: m.consumableId, placeId: m.placeId, type: m.type, delta, counted: m.type === 'count' ? m.quantity : null, orderId: m.orderId ?? null, batchId: m.batchId, by: m.by, note: m.note ?? '', at });
  }
  // ponytail: check-then-insert; two copies of one count arriving at the very same instant: the unique index keeps one.
  if (docs.length) await ConsumableMove.insertMany(docs, { ordered: false }).catch((e) => { if (!isDup(e) && !(e as { writeErrors?: unknown[] }).writeErrors) throw e; });
  return docs.length;
}

/** The batchId of a consumable leaving with an order: the same at the run's start and at reception, so it leaves once. */
export const outBatch = (orderId: Oid, consumableId: Oid) => `out:${orderId}:${consumableId}`;

/** The stock of these products in one place now. */
export async function stockAt(companyId: Oid, placeId: Oid, consumableIds: Oid[]) {
  const rows = await ConsumableMove.aggregate<{ _id: Oid; n: number }>([
    { $match: { companyId, placeId, consumableId: { $in: consumableIds } } },
    { $group: { _id: '$consumableId', n: { $sum: '$delta' } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.n]));
}

const nameOf = async (company: Principal) => (await User.findById(company.id, { name: 1 }).lean())?.name ?? '';

/** Stocked in a depot (`in`), or counted in any place (`count`) by the brand. */
export async function addStock(company: Principal, id: string, b: { batchId: string; type: 'in' | 'count'; placeId: string; quantity: number; note?: string }) {
  const supply = await findSupply(company, id);
  if (supply.retiredAt) throw new HttpError(409, 'This product is no longer used', 'SUPPLY_RETIRED');
  const place = await LogisticsPlace.findOne({ $and: [scopeFor(company), { _id: b.placeId, archivedAt: null }] }, { kind: 1 }).lean();
  if (!place || (b.type === 'in' && place.kind !== 'depot')) throw new HttpError(400, `placeId: must be one of your ${b.type === 'in' ? 'depots' : 'places'}`);
  if (b.type === 'in' && b.quantity < 1) throw new HttpError(400, 'quantity: must be at least 1');
  const saved = await saveMoves(supply.companyId, [{ consumableId: supply._id, placeId: place._id, type: b.type, quantity: b.quantity, batchId: `${b.batchId}:${id}`, by: await nameOf(company), note: b.note }]);
  if (saved) audit('logistics.supply_stock', { actorId: company.id, supplyId: id, placeId: b.placeId, type: b.type, quantity: b.quantity });
  return oneSupply(company, id);
}

// ---- Counting on site, from the QR of the stand (no account) ----

/** The site a count link opens, or 404 (bad or replaced link, archived site). */
async function siteFromLink(token: string) {
  const site = await LogisticsPlace.findById(linkId(token)).lean();
  if (!site || site.kind !== 'site' || site.archivedAt || !verifyLink('count', token, site.countLinkVersion ?? 0)) throw NOT_FOUND();
  return site;
}

async function view(site: { _id: Oid; companyId: Oid; name: string; address?: string; city?: string }): Promise<CountView> {
  const [rows, last] = await Promise.all([
    Consumable.find({ companyId: site.companyId, retiredAt: null }, { name: 1, kind: 1, ean: 1 }).sort({ name: 1 }).limit(500).lean(),
    ConsumableMove.findOne({ companyId: site.companyId, placeId: site._id, type: 'count' }, { at: 1, by: 1 }).sort({ at: -1 }).lean(),
  ]);
  return {
    site: { name: site.name, address: site.address ?? '', city: site.city ?? '' },
    supplies: rows.map((r) => ({ id: String(r._id), name: r.name, kind: r.kind, ean: r.ean ?? null })),
    lastCount: last ? { at: last.at.toISOString(), by: last.by ?? '' } : null,
  };
}

export const countView = async (token: string) => view(await siteFromLink(token));

/** A count made on site: each product as seen. Products not listed are not counted (not set to 0). */
export async function submitCount(token: string, b: { batchId: string; counts: { supplyId: string; counted: number }[]; at?: string; by?: string }) {
  const site = await siteFromLink(token);
  const ids = [...new Set(b.counts.map((c) => c.supplyId))];
  const own = new Set((await Consumable.find({ companyId: site.companyId, _id: { $in: ids }, retiredAt: null }, { _id: 1 }).lean()).map((r) => String(r._id)));
  const at = b.at ? new Date(b.at) : new Date();
  const saved = await saveMoves(site.companyId, b.counts.filter((c) => own.has(c.supplyId)).map((c) => ({
    consumableId: new Types.ObjectId(c.supplyId), placeId: site._id, type: 'count' as const, quantity: c.counted, batchId: `${b.batchId}:${c.supplyId}`, by: b.by?.trim() || 'sur place', at,
  })));
  if (saved) audit('logistics.supply_counted', { placeId: String(site._id), products: saved });
  return view(site);
}
