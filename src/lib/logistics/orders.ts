import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { Asset as AssetModel } from '@/models/Asset';
import { Consumable } from '@/models/Consumable';
import { LogisticsOrder, type LogisticsOrderDoc } from '@/models/LogisticsOrder';
import { LogisticsPlace, type LogisticsPlaceDoc } from '@/models/LogisticsPlace';
import { LogisticsTour } from '@/models/LogisticsTour';
import { moveAssets, NOT_FOUND, scopeFor, toAssets } from './assets';
import { newCode } from './codes';
import { ACTIVE_ORDER, PICK_REFUSALS, type Order, type OrderStatus } from './delivery-schemas';
import type { AssetCategory, AssetStatus, PlaceKind } from './schemas';
import { getCampaign } from '../campaigns/service';
import { stockAt } from './supplies';
import { linkToken } from './tokens';

/**
 * Lot 2: equipment orders. A brand asks for quantities per category for a site and a period; the pieces are chosen by
 * scanning them in the depot (pick), travel with a tour (tours.ts) and are checked on arrival (reception.ts). A return
 * (lot 6) is an order going back: made from a delivered order with the pieces still on site, it is ready at once, goes on
 * a return run, and is checked at the depot. Consumables (lot 5) travel with an order by quantity: set aside in the depot
 * (prepareSupplies), out of the depot's stock when the run starts, counted on arrival.
 */

export type PlaceBrief = { id: string; name: string; kind: PlaceKind; address: string; city: string; location: { lat: number; lng: number } | null };
export const placeBrief = (p: Pick<LogisticsPlaceDoc, '_id' | 'name' | 'kind' | 'address' | 'city' | 'location'>): PlaceBrief => ({
  id: String(p._id),
  name: p.name,
  kind: p.kind,
  address: p.address ?? '',
  city: p.city ?? '',
  location: p.location ? { lat: p.location.lat, lng: p.location.lng } : null,
});

const day = (d: Date) => d.toISOString().slice(0, 10);
const fromDay = (s: string) => new Date(`${s}T00:00:00.000Z`);
/** Once ready, an order has a delivery note whose QR opens its reception (no account needed). */
const RECEIVABLE: readonly OrderStatus[] = ['ready', 'in_transit', 'delivered', 'delivered_issues'];

/** Orders + their places, pieces and tour in a handful of queries (no N+1). */
export async function toOrders(rows: LogisticsOrderDoc[]): Promise<Order[]> {
  const placeIds = [...new Set(rows.flatMap((o) => [String(o.siteId), String(o.depotId)]))];
  const assetIds = rows.flatMap((o) => o.picked);
  const tourIds = [...new Set(rows.flatMap((o) => (o.tourId ? [String(o.tourId)] : [])))];
  const supplyIds = rows.flatMap((o) => (o.supplies ?? []).map((s) => s.consumableId));
  const [places, assets, tours, products] = await Promise.all([
    LogisticsPlace.find({ _id: { $in: placeIds } }).lean(),
    assetIds.length ? AssetModel.find({ _id: { $in: assetIds } }).lean().then(toAssets) : [],
    tourIds.length ? LogisticsTour.find({ _id: { $in: tourIds } }, { date: 1, status: 1 }).lean() : [],
    supplyIds.length ? Consumable.find({ _id: { $in: supplyIds } }, { name: 1, kind: 1, ean: 1 }).lean() : [],
  ]);
  const product = new Map(products.map((p) => [String(p._id), p]));
  const place = new Map(places.map((p) => [String(p._id), placeBrief(p)]));
  const asset = new Map(assets.map((a) => [a.id, a]));
  const tour = new Map(tours.map((t) => [String(t._id), { id: String(t._id), date: day(t.date), status: t.status }]));
  const missingPlace: PlaceBrief = { id: '', name: '', kind: 'site', address: '', city: '', location: null };
  return rows.map((o) => {
    const picked = o.picked.flatMap((id) => asset.get(String(id)) ?? []);
    return {
      id: String(o._id),
      kind: o.kind ?? 'delivery',
      returnOf: o.returnOf ? String(o.returnOf) : null,
      campaignId: o.campaignId ? String(o.campaignId) : null,
      number: o.number,
      status: o.status,
      site: place.get(String(o.siteId)) ?? missingPlace,
      depot: place.get(String(o.depotId)) ?? missingPlace,
      from: day(o.from),
      to: day(o.to),
      note: o.note ?? '',
      lines: o.lines.map((l) => ({ category: l.category, quantity: l.quantity, picked: picked.filter((a) => a.category === l.category).length })),
      supplies: (o.supplies ?? []).flatMap((s) => {
        const p = product.get(String(s.consumableId));
        return p ? [{ id: String(p._id), name: p.name, kind: p.kind, ean: p.ean ?? null, quantity: s.quantity, prepared: s.prepared ?? 0, received: s.received ?? null }] : [];
      }),
      picked,
      tour: o.tourId ? (tour.get(String(o.tourId)) ?? null) : null,
      receptionPath: RECEIVABLE.includes(o.status) ? `/reception/${linkToken('reception', String(o._id))}` : null,
      reception: o.reception
        ? {
            at: o.reception.at.toISOString(),
            by: o.reception.by ?? '',
            checked: o.reception.checked ?? [],
            missing: o.reception.missing ?? [],
            extra: o.reception.extra ?? [],
            damaged: o.reception.damaged ?? [],
            photoIds: (o.reception.photoIds ?? []).map(String),
            gps: o.reception.gps ? { lat: o.reception.gps.lat, lng: o.reception.gps.lng, accuracy: o.reception.gps.accuracy ?? null } : null,
            note: o.reception.note ?? '',
          }
        : null,
      incidents: (o.incidents ?? []).map((i) => ({
        type: i.type, code: i.code, name: i.name, note: i.note, photoId: i.photoId ? String(i.photoId) : null, at: i.at.toISOString(),
        supplyId: i.consumableId ? String(i.consumableId) : null, quantity: i.quantity ?? null,
      })),
      costCents: o.costCents ?? null,
      createdAt: o.createdAt.toISOString(),
    };
  });
}

export async function findOrder(company: Principal, id: string) {
  const order = await LogisticsOrder.findOne({ $and: [scopeFor(company), { _id: id }] }).lean();
  if (!order) throw NOT_FOUND();
  return order;
}

export const getOrder = async (company: Principal, id: string) => (await toOrders([await findOrder(company, id)]))[0];

/** The brand's orders, by status and/or for one campaign (module 2 lists a campaign's orders with `campaignId`). */
export async function listOrders(company: Principal, q: { status?: OrderStatus; campaignId?: string } = {}) {
  const filters: Record<string, unknown>[] = [scopeFor(company)];
  if (q.status) filters.push({ status: q.status });
  if (q.campaignId !== undefined) {
    if (!/^[a-f\d]{24}$/i.test(q.campaignId)) return []; // not an id: no campaign has orders
    filters.push({ campaignId: new Types.ObjectId(q.campaignId) });
  }
  // ponytail: latest 200; add paging when a brand runs more orders than fit a screen.
  const rows = await LogisticsOrder.find({ $and: filters }).sort({ from: 1, createdAt: -1 }).limit(200).lean();
  return toOrders(rows);
}

/** A place of the caller's of the given kind, not archived, or a 400 naming the field. */
export async function placeOf(company: Principal, id: string, kind: PlaceKind, field: string) {
  const p = await LogisticsPlace.findOne({ $and: [scopeFor(company), { _id: id, kind, archivedAt: null }] }).lean();
  if (!p) throw new HttpError(400, `${field}: must be one of your ${kind === 'site' ? 'sites' : 'depots'}`);
  return p;
}

type Supplies = NonNullable<LogisticsOrderDoc['supplies']>;

/** confirmed -> preparing -> ready as pieces are picked and consumables set aside (and back when some are put back or lines grow). */
function progressOf(lines: LogisticsOrderDoc['lines'], pickedCategories: AssetCategory[], supplies: Supplies = []): OrderStatus {
  if (!pickedCategories.length && !supplies.some((s) => s.prepared > 0)) return 'confirmed';
  const full = lines.every((l) => pickedCategories.filter((c) => c === l.category).length >= l.quantity) && supplies.every((s) => s.prepared >= s.quantity);
  return full ? 'ready' : 'preparing';
}

/**
 * One of the caller's campaigns (module 2), through its public service, never its models; a 400 otherwise. An archived
 * campaign takes no new order.
 */
async function ownCampaign(company: Principal, id: string) {
  const c = await getCampaign(company, id).catch((e) => { if (e instanceof HttpError && e.status === 404) return null; throw e; });
  if (!c || c.status === 'archived') throw new HttpError(400, 'campaignId: must be one of your campaigns, not archived');
  return new Types.ObjectId(id);
}

/** The caller's products in use, or a 400 naming the field. */
async function ownSupplies(company: Principal, list: { supplyId: string; quantity: number }[], field: string) {
  const ids = list.map((s) => s.supplyId);
  const found = await Consumable.countDocuments({ $and: [scopeFor(company), { _id: { $in: ids }, retiredAt: null }] });
  if (found !== new Set(ids).size) throw new HttpError(400, `${field}: must be your products, still in use`);
}

/** A new order with a number of its own. */
async function insertOrder(company: Principal, fields: Partial<LogisticsOrderDoc>) {
  for (let attempt = 0; ; attempt++) {
    try {
      const order = await LogisticsOrder.create({ ...scopeFor(company), number: newCode(), ...fields });
      audit('logistics.order_created', { actorId: company.id, orderId: String(order._id), kind: order.kind });
      return getOrder(company, String(order._id));
    } catch (e) {
      // A number already used (about 1 in a billion): draw another.
      if ((e as { code?: number }).code !== 11000 || attempt >= 4) throw e;
    }
  }
}

type SupplyLine = { supplyId: string; quantity: number };
const toSupplyDocs = (list: SupplyLine[], before: Supplies = []): Supplies => list.map((s) => {
  const was = before.find((x) => String(x.consumableId) === s.supplyId);
  // What was already set aside stays, up to the new quantity (the rest goes back on the shelf).
  return { consumableId: new Types.ObjectId(s.supplyId), quantity: s.quantity, prepared: Math.min(was?.prepared ?? 0, s.quantity), received: null };
});

export async function createOrder(
  company: Principal,
  b: { siteId: string; depotId: string; from: string; to: string; lines: { category: AssetCategory; quantity: number }[]; supplies?: SupplyLine[]; campaignId?: string; note?: string },
) {
  const [, , , campaignId] = await Promise.all([
    placeOf(company, b.siteId, 'site', 'siteId'), placeOf(company, b.depotId, 'depot', 'depotId'), b.supplies?.length && ownSupplies(company, b.supplies, 'supplies'),
    b.campaignId ? ownCampaign(company, b.campaignId) : null,
  ]);
  return insertOrder(company, {
    siteId: new Types.ObjectId(b.siteId), depotId: new Types.ObjectId(b.depotId), from: fromDay(b.from), to: fromDay(b.to), lines: b.lines, supplies: toSupplyDocs(b.supplies ?? []), campaignId, note: b.note ?? '',
  });
}

/** Consumables set aside in the depot: the quantity of each listed product now (set, not added, so a retry changes nothing). */
export async function prepareSupplies(company: Principal, id: string, b: { prepared: SupplyLine[] }) {
  const order = await findOrder(company, id);
  if (order.kind === 'return' || !['confirmed', 'preparing', 'ready'].includes(order.status)) throw new HttpError(409, 'This order is not being prepared', 'ORDER_NOT_PREPARING');
  const supplies = (order.supplies ?? []).map((s) => ({ ...s }));
  for (const p of b.prepared) {
    const line = supplies.find((s) => String(s.consumableId) === p.supplyId);
    if (!line) throw new HttpError(400, `prepared: ${p.supplyId} is not in this order`);
    if (p.quantity > line.quantity) throw new HttpError(400, 'prepared: more than the order asks for');
    line.prepared = p.quantity;
  }
  const categories = (await AssetModel.find({ _id: { $in: order.picked } }, { category: 1 }).lean()).map((a) => a.category);
  await LogisticsOrder.updateOne({ _id: order._id }, { $set: { supplies, status: progressOf(order.lines, categories, supplies) } });
  audit('logistics.order_supplies_prepared', { actorId: company.id, orderId: id, products: b.prepared.length });
  return getOrder(company, id);
}

/**
 * Lot 6: bring a delivered order's pieces back. Takes those still on its site and not already on another return (or only
 * `codes`, all of which must be), and makes a return, ready for a return run.
 */
export async function createReturn(company: Principal, id: string, b: { date: string; depotId?: string; codes?: string[] }) {
  const order = await findOrder(company, id);
  if ((order.kind ?? 'delivery') !== 'delivery' || !['delivered', 'delivered_issues'].includes(order.status)) throw new HttpError(409, 'Only a delivered order can come back', 'ORDER_NOT_DELIVERED');
  const depotId = b.depotId ? (await placeOf(company, b.depotId, 'depot', 'depotId'))._id : order.depotId;
  const onSite = await AssetModel.find({ $and: [scopeFor(company), { _id: { $in: order.picked }, status: 'site', placeId: order.siteId, retiredAt: null }] }).lean();
  const held = new Set((await LogisticsOrder.find({ $and: [scopeFor(company), { kind: 'return', status: { $in: ACTIVE_ORDER }, picked: { $in: onSite.map((a) => a._id) } }] }, { picked: 1 }).lean()).flatMap((o) => o.picked.map(String)));
  const free = onSite.filter((a) => !held.has(String(a._id)));
  const pieces = b.codes ? free.filter((a) => b.codes!.includes(a.code)) : free;
  if (b.codes && pieces.length !== new Set(b.codes).size) throw new HttpError(409, 'Some of these pieces are not on site, or already on a return', 'PIECE_NOT_RETURNABLE');
  // The consumables of this delivery still on site come back too (not when only some pieces are chosen).
  const delivered = (order.supplies ?? []).map((s) => s.consumableId);
  const left = b.codes || !delivered.length ? new Map<string, number>() : await stockAt(order.companyId, order.siteId, delivered);
  const supplies = delivered.flatMap((id) => {
    const n = left.get(String(id)) ?? 0;
    return n > 0 ? [{ consumableId: id, quantity: n, prepared: n, received: null }] : [];
  });
  if (!pieces.length && !supplies.length) throw new HttpError(409, 'Nothing left to bring back from this order', 'NOTHING_TO_RETURN');
  const lines = [...new Set(pieces.map((a) => a.category))].map((category) => ({ category, quantity: pieces.filter((a) => a.category === category).length }));
  return insertOrder(company, {
    kind: 'return', returnOf: order._id, campaignId: order.campaignId ?? null, siteId: order.siteId, depotId, from: fromDay(b.date), to: fromDay(b.date), lines, supplies, picked: pieces.map((a) => a._id), status: 'ready', note: '',
  });
}

const EDITABLE: readonly OrderStatus[] = ['draft', 'confirmed', 'preparing', 'ready'];

export async function updateOrder(
  company: Principal,
  id: string,
  b: { siteId?: string; depotId?: string; from?: string; to?: string; lines?: { category: AssetCategory; quantity: number }[]; supplies?: SupplyLine[]; campaignId?: string | null; note?: string; status?: 'confirmed' | 'cancelled' },
) {
  const order = await findOrder(company, id);
  const $set: Record<string, unknown> = {};
  // The campaign is accounting, not preparation: it can be set or corrected at any time, a return included.
  if (b.campaignId !== undefined) {
    const campaignId = b.campaignId ? await ownCampaign(company, b.campaignId) : null;
    await LogisticsOrder.updateOne({ _id: order._id }, { $set: { campaignId } });
    audit('logistics.order_campaign', { actorId: company.id, orderId: id, campaignId: b.campaignId });
    if (!Object.entries(b).some(([k, v]) => k !== 'campaignId' && v !== undefined)) return getOrder(company, id);
  }
  if (order.kind === 'return' && b.status !== 'cancelled') throw new HttpError(409, 'A return can only be cancelled (or tied to a campaign)', 'ORDER_IS_RETURN');

  if (b.status === 'cancelled') {
    if (!EDITABLE.includes(order.status)) throw new HttpError(409, 'This order has left the depot', 'ORDER_LEFT');
    // The picked pieces stay in the depot and are free again; a planned tour loses this stop.
    if (order.tourId) await LogisticsTour.updateOne({ $and: [scopeFor(company), { _id: order.tourId, status: 'planned' }] }, { $pull: { stops: { orderId: order._id } } });
    await LogisticsOrder.updateOne({ _id: order._id }, { $set: { status: 'cancelled', picked: [], tourId: null } });
    audit('logistics.order_cancelled', { actorId: company.id, orderId: id });
    return getOrder(company, id);
  }

  const changes = b.siteId || b.depotId || b.from || b.to || b.lines || b.supplies || b.note !== undefined;
  if (changes && !EDITABLE.includes(order.status)) throw new HttpError(409, 'This order has left the depot', 'ORDER_LEFT');
  if (b.siteId) { await placeOf(company, b.siteId, 'site', 'siteId'); $set.siteId = b.siteId; }
  if (b.depotId && b.depotId !== String(order.depotId)) {
    if (order.picked.length) throw new HttpError(409, 'Put the picked pieces back before changing the depot', 'ORDER_HAS_PIECES');
    await placeOf(company, b.depotId, 'depot', 'depotId');
    $set.depotId = b.depotId;
  }
  const from = b.from ?? day(order.from);
  const to = b.to ?? day(order.to);
  if (from > to) throw new HttpError(400, 'to: must not be before from');
  if (b.from) $set.from = fromDay(b.from);
  if (b.to) $set.to = fromDay(b.to);
  if (b.note !== undefined) $set.note = b.note;

  const pickedCategories = (await AssetModel.find({ _id: { $in: order.picked } }, { category: 1 }).lean()).map((a) => a.category);
  const lines = b.lines ?? order.lines;
  if (b.lines) {
    for (const c of new Set(pickedCategories)) {
      const wanted = lines.find((l) => l.category === c)?.quantity ?? 0;
      if (pickedCategories.filter((x) => x === c).length > wanted) throw new HttpError(409, 'More pieces are picked than this asks for: put some back first', 'ORDER_HAS_PIECES');
    }
    $set.lines = lines;
  }
  let supplies = order.supplies ?? [];
  if (b.supplies) {
    if (b.supplies.length) await ownSupplies(company, b.supplies, 'supplies');
    supplies = toSupplyDocs(b.supplies, supplies);
    $set.supplies = supplies;
  }
  if (!lines.length && !supplies.length) throw new HttpError(400, 'lines: ask for at least one piece or one consumable');

  let status = order.status;
  if (b.status === 'confirmed') {
    if (order.status !== 'draft') throw new HttpError(409, 'Only a draft can be confirmed', 'ORDER_NOT_DRAFT');
    status = 'confirmed';
  }
  if (status !== 'draft') status = progressOf(lines, pickedCategories, supplies);
  $set.status = status;

  await LogisticsOrder.updateOne({ _id: order._id }, { $set });
  return getOrder(company, id);
}

/**
 * Picking by scan: each code must be one of the caller's pieces, in the order's depot, not retired, not held by another
 * active order, and of a category the order still needs. `remove` puts pieces back. A scan session (batchId) sent twice
 * changes nothing. Refusals come back with their reason (and, for a piece recorded elsewhere, where), the rest is applied.
 * `here`: the person has the piece in hand in the depot although it is recorded elsewhere (its arrival was never
 * scanned): it is moved to the depot first, with a history line saying so, then picked.
 */
export async function pickAssets(company: Principal, id: string, b: { codes: string[]; batchId: string; remove?: boolean; here?: boolean }) {
  const order = await findOrder(company, id);
  if (order.kind === 'return') throw new HttpError(409, 'A return is not prepared', 'ORDER_NOT_PREPARING');
  if (order.pickBatches.includes(b.batchId)) return { order: await getOrder(company, id), picked: [], removed: [], refused: [], alreadyApplied: true };
  if (!['confirmed', 'preparing', 'ready'].includes(order.status)) throw new HttpError(409, 'This order is not being prepared', 'ORDER_NOT_PREPARING');

  const codes = [...new Set(b.codes)];
  if (b.here && !b.remove) {
    const found = await AssetModel.find({ $and: [scopeFor(company), { code: { $in: codes }, retiredAt: null, $or: [{ status: { $ne: 'depot' } }, { placeId: { $ne: order.depotId } }] }] }, { code: 1 }).lean();
    // Never one that another order holds (on its way to another store): that one stays refused as "taken".
    const busy = new Set((await LogisticsOrder.find({ $and: [scopeFor(company), { _id: { $ne: order._id }, status: { $in: ACTIVE_ORDER }, picked: { $in: found.map((a) => a._id) } }] }, { picked: 1 }).lean()).flatMap((o) => o.picked.map(String)));
    const away = found.filter((a) => !busy.has(String(a._id)));
    if (away.length) await moveAssets(company, { batchId: `${b.batchId}:here`, codes: away.map((a) => a.code), to: { status: 'depot', placeId: String(order.depotId) }, note: `Trouvée au dépôt en préparant ${order.number}` });
  }
  const assets = await AssetModel.find({ $and: [scopeFor(company), { code: { $in: codes } }] }).lean();
  const byCode = new Map(assets.map((a) => [a.code, a]));
  const pickedNow = new Set(order.picked.map(String));
  const refused: { code: string; reason: (typeof PICK_REFUSALS)[number]; status?: AssetStatus; place?: string }[] = [];
  const placeNames = new Map((await LogisticsPlace.find({ _id: { $in: assets.flatMap((a) => a.placeId ?? []) } }, { name: 1 }).lean()).map((p) => [String(p._id), p.name]));
  const picked: string[] = [];
  const removed: string[] = [];

  if (b.remove) {
    for (const code of codes) {
      const a = byCode.get(code);
      if (a && pickedNow.delete(String(a._id))) removed.push(code);
    }
  } else {
    const held = new Set(
      (await LogisticsOrder.find({ $and: [scopeFor(company), { _id: { $ne: order._id }, status: { $in: ACTIVE_ORDER }, picked: { $in: assets.map((a) => a._id) } }] }, { picked: 1 }).lean())
        .flatMap((o) => o.picked.map(String)),
    );
    const current = await AssetModel.find({ _id: { $in: order.picked } }, { category: 1 }).lean();
    const count = new Map<string, number>();
    for (const a of current) count.set(a.category, (count.get(a.category) ?? 0) + 1);
    for (const code of codes) {
      const a = byCode.get(code);
      if (!a) { refused.push({ code, reason: 'not_found' }); continue; }
      if (pickedNow.has(String(a._id))) continue; // already in this order: nothing to do
      if (a.retiredAt) { refused.push({ code, reason: 'retired' }); continue; }
      if (a.inRepair) { refused.push({ code, reason: 'in_repair' }); continue; }
      if (held.has(String(a._id))) { refused.push({ code, reason: 'taken' }); continue; }
      if (a.status !== 'depot' || String(a.placeId) !== String(order.depotId)) {
        refused.push({ code, reason: 'wrong_place', status: a.status, ...(a.placeId && placeNames.has(String(a.placeId)) && { place: placeNames.get(String(a.placeId)) }) });
        continue;
      }
      const wanted = order.lines.find((l) => l.category === a.category)?.quantity ?? 0;
      if ((count.get(a.category) ?? 0) >= wanted) { refused.push({ code, reason: 'not_needed' }); continue; }
      count.set(a.category, (count.get(a.category) ?? 0) + 1);
      pickedNow.add(String(a._id));
      picked.push(code);
    }
  }

  const ids = [...pickedNow].map((x) => new Types.ObjectId(x));
  const categories = (await AssetModel.find({ _id: { $in: ids } }, { category: 1 }).lean()).map((a) => a.category);
  // ponytail: last write wins if two people pick the same order at the same second; a per-order lock if that happens.
  await LogisticsOrder.updateOne({ _id: order._id }, { $set: { picked: ids, status: progressOf(order.lines, categories, order.supplies) }, $push: { pickBatches: { $each: [b.batchId], $slice: -200 } } });
  if (picked.length || removed.length) audit('logistics.order_picked', { actorId: company.id, orderId: id, picked: picked.length, removed: removed.length });
  return { order: await getOrder(company, id), picked, removed, refused, alreadyApplied: false };
}
