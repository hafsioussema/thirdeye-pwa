import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { Asset as AssetModel, type AssetDoc } from '@/models/Asset';
import { AssetEvent, type AssetEventDoc } from '@/models/AssetEvent';
import { LogisticsPlace, type LogisticsPlaceDoc } from '@/models/LogisticsPlace';
import { User } from '@/models/User';
import { newCode } from './codes';
import {
  PLACE_FOR_STATUS,
  type Asset,
  type AssetCategory,
  type AssetCondition,
  type AssetEventView,
  type AssetStatus,
  type Passport,
  type Place,
  type PlaceKind,
} from './schemas';

/**
 * THE scope rule of this module: a brand only ever sees its own places, equipment and history.
 * Every query ANDs this in; the owner always comes from the principal, never from the request.
 */
const scopeFor = (company: Principal) => ({ companyId: new Types.ObjectId(company.id) });
const NOT_FOUND = () => new HttpError(404, 'Not Found');

type Gps = { lat: number; lng: number; accuracy?: number };
type PlaceRef = { id: string; name: string; kind: PlaceKind } | null;

// ---- Mappers (keep in sync with the response schemas) ----

const ref = (p: Pick<LogisticsPlaceDoc, '_id' | 'name' | 'kind'> | undefined): PlaceRef => (p ? { id: String(p._id), name: p.name, kind: p.kind } : null);

/** Assets + their places in two queries (no N+1). */
async function toAssets(rows: AssetDoc[]): Promise<Asset[]> {
  const ids = [...new Set(rows.flatMap((r) => (r.placeId ? [String(r.placeId)] : [])))];
  const places = ids.length ? await LogisticsPlace.find({ _id: { $in: ids } }, { name: 1, kind: 1 }).lean() : [];
  const byId = new Map(places.map((p) => [String(p._id), p]));
  return rows.map((r) => ({
    id: String(r._id),
    code: r.code,
    name: r.name,
    category: r.category,
    condition: r.condition,
    status: r.status,
    place: ref(r.placeId ? byId.get(String(r.placeId)) : undefined),
    valueCents: r.valueCents ?? null,
    note: r.note ?? '',
    updatedAt: r.updatedAt.toISOString(),
  }));
}

async function toEvents(rows: AssetEventDoc[]): Promise<AssetEventView[]> {
  const placeIds = [...new Set(rows.flatMap((e) => [e.from?.placeId, e.to?.placeId]).flatMap((id) => (id ? [String(id)] : [])))];
  const userIds = [...new Set(rows.map((e) => String(e.by)))];
  const [places, users] = await Promise.all([
    placeIds.length ? LogisticsPlace.find({ _id: { $in: placeIds } }, { name: 1, kind: 1 }).lean() : [],
    User.find({ _id: { $in: userIds } }, { name: 1 }).lean(),
  ]);
  const placeById = new Map(places.map((p) => [String(p._id), p]));
  const nameById = new Map(users.map((u) => [String(u._id), u.name]));
  const where = (w: AssetEventDoc['from']) => (w ? { status: w.status, place: ref(w.placeId ? placeById.get(String(w.placeId)) : undefined) } : null);
  return rows.map((e) => ({
    id: String(e._id),
    type: e.type,
    from: where(e.from),
    to: where(e.to),
    condition: e.condition ?? null,
    note: e.note ?? '',
    gps: e.gps ? { lat: e.gps.lat, lng: e.gps.lng, accuracy: e.gps.accuracy ?? null } : null,
    by: nameById.get(String(e.by)) ?? '',
    at: e.at.toISOString(),
  }));
}

// ---- Places ----

export async function listPlaces(company: Principal, opts: { includeArchived?: boolean } = {}): Promise<Place[]> {
  const filter = opts.includeArchived ? scopeFor(company) : { $and: [scopeFor(company), { archivedAt: null }] };
  const rows = await LogisticsPlace.find(filter).sort({ kind: 1, name: 1 }).limit(200).lean();
  const counts = await AssetModel.aggregate<{ _id: Types.ObjectId; n: number }>([
    { $match: { ...scopeFor(company), placeId: { $in: rows.map((r) => r._id) } } },
    { $group: { _id: '$placeId', n: { $sum: 1 } } },
  ]);
  const n = new Map(counts.map((c) => [String(c._id), c.n]));
  return rows.map((r) => ({
    id: String(r._id),
    kind: r.kind,
    name: r.name,
    address: r.address ?? '',
    city: r.city ?? '',
    archived: Boolean(r.archivedAt),
    assets: n.get(String(r._id)) ?? 0,
  }));
}

export async function createPlace(company: Principal, b: { kind: PlaceKind; name: string; address?: string; city?: string }) {
  const row = await LogisticsPlace.create({ ...scopeFor(company), kind: b.kind, name: b.name, address: b.address ?? '', city: b.city ?? '' });
  audit('logistics.place_created', { actorId: company.id, placeId: String(row._id), kind: b.kind });
  return (await listPlaces(company)).find((p) => p.id === String(row._id))!;
}

export async function updatePlace(company: Principal, id: string, b: { name?: string; address?: string; city?: string; archived?: boolean }) {
  const own = { $and: [scopeFor(company), { _id: id }] };
  if (!(await LogisticsPlace.exists(own))) throw NOT_FOUND();
  if (b.archived && (await AssetModel.exists({ ...scopeFor(company), placeId: new Types.ObjectId(id) }))) {
    throw new HttpError(409, 'Move the equipment out of this place before archiving it', 'PLACE_NOT_EMPTY');
  }
  const { archived, ...fields } = b;
  await LogisticsPlace.updateOne(own, { $set: { ...fields, ...(archived !== undefined && { archivedAt: archived ? new Date() : null }) } }, { runValidators: true });
  audit('logistics.place_updated', { actorId: company.id, placeId: id, archived: archived ?? null });
  return (await listPlaces(company, { includeArchived: true })).find((p) => p.id === id)!;
}

/** A place of the caller, of the right kind, not archived; 400 otherwise (the request names it, so it is input). */
async function usablePlace(company: Principal, placeId: string, kind: PlaceKind | null) {
  const place = await LogisticsPlace.findOne({ $and: [scopeFor(company), { _id: placeId, archivedAt: null }] }, { kind: 1 }).lean();
  if (!place) throw new HttpError(400, 'placeId: unknown place');
  if (kind && place.kind !== kind) throw new HttpError(400, `placeId: must be a ${kind}`);
  return place;
}

// ---- Assets ----

export async function listAssets(company: Principal, q: { status?: AssetStatus; category?: AssetCategory; placeId?: string; q?: string }) {
  const filters: Record<string, unknown>[] = [scopeFor(company)];
  if (q.status) filters.push({ status: q.status });
  if (q.category) filters.push({ category: q.category });
  if (q.placeId) filters.push({ placeId: new Types.ObjectId(q.placeId) });
  if (q.q) {
    const safe = q.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filters.push({ $or: [{ name: { $regex: safe, $options: 'i' } }, { code: q.q.toUpperCase() }] });
  }
  // ponytail: first 200 only, a cursor when a brand owns more equipment than fits a screen.
  const rows = await AssetModel.find({ $and: filters }).sort({ updatedAt: -1 }).limit(200).lean();
  return toAssets(rows);
}

/** How many pieces per status, for the summary tiles. */
export async function countByStatus(company: Principal) {
  const rows = await AssetModel.aggregate<{ _id: AssetStatus; n: number }>([{ $match: scopeFor(company) }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  return Object.fromEntries(rows.map((r) => [r._id, r.n])) as Partial<Record<AssetStatus, number>>;
}

/** N identical pieces in a depot, each with its own code. A code that already exists (about 1 in a billion) is redrawn. */
export async function createAssets(
  company: Principal,
  b: { name: string; category: AssetCategory; quantity: number; placeId: string; valueCents?: number; note?: string },
) {
  await usablePlace(company, b.placeId, 'depot');
  const base = { ...scopeFor(company), name: b.name, category: b.category, condition: 'good', status: 'depot', placeId: new Types.ObjectId(b.placeId), valueCents: b.valueCents ?? null, note: b.note ?? '' };
  const made: AssetDoc[] = [];
  let missing = b.quantity;
  for (let attempt = 0; missing > 0 && attempt < 5; attempt++) {
    const docs = Array.from({ length: missing }, () => ({ ...base, code: newCode() }));
    try {
      made.push(...((await AssetModel.insertMany(docs, { ordered: false })).map((d) => d.toObject()) as AssetDoc[]));
    } catch (e) {
      const inserted = (e as { insertedDocs?: { toObject: () => AssetDoc }[] }).insertedDocs ?? [];
      if ((e as { code?: number }).code !== 11000 && !(e as { writeErrors?: unknown[] }).writeErrors) throw e;
      made.push(...inserted.map((d) => d.toObject()));
    }
    missing = b.quantity - made.length;
  }
  if (missing > 0) throw new HttpError(503, 'Could not create unique codes, try again');
  await AssetEvent.insertMany(made.map((a) => ({ assetId: a._id, ...scopeFor(company), type: 'created', to: { status: 'depot', placeId: a.placeId }, by: company.id })));
  audit('logistics.assets_created', { actorId: company.id, count: made.length, placeId: b.placeId });
  return toAssets(made);
}

export async function getPassport(company: Principal, code: string): Promise<Passport> {
  const asset = await AssetModel.findOne({ $and: [scopeFor(company), { code }] }).lean();
  if (!asset) throw NOT_FOUND();
  const events = await AssetEvent.find({ $and: [scopeFor(company), { assetId: asset._id }] }).sort({ at: -1, _id: -1 }).limit(200).lean();
  const [view] = await toAssets([asset]);
  return { asset: view, events: await toEvents(events) };
}

/**
 * One scan session: every listed piece goes to the same destination. Each piece is updated atomically and gets its
 * passport line. Codes that are not the caller's (or do not exist) come back in `notFound`, never as an error that
 * would tell them apart.
 */
export async function moveAssets(company: Principal, b: { codes: string[]; to: { status: AssetStatus; placeId?: string }; note?: string; gps?: Gps }) {
  if (b.to.placeId) await usablePlace(company, b.to.placeId, PLACE_FOR_STATUS[b.to.status]);
  const placeId = b.to.placeId ? new Types.ObjectId(b.to.placeId) : null;
  const codes = [...new Set(b.codes)];
  const moved: AssetDoc[] = [];
  const notFound: string[] = [];
  // ponytail: one update per piece (≤ 100), sequential; a bulkWrite if scan sessions get much bigger.
  for (const code of codes) {
    const before = await AssetModel.findOneAndUpdate({ $and: [scopeFor(company), { code }] }, { $set: { status: b.to.status, placeId } }, { returnDocument: 'before' }).lean();
    if (!before) {
      notFound.push(code);
      continue;
    }
    await AssetEvent.create({
      assetId: before._id,
      ...scopeFor(company),
      type: 'moved',
      from: { status: before.status, placeId: before.placeId ?? null },
      to: { status: b.to.status, placeId },
      note: b.note ?? '',
      gps: b.gps ?? null,
      by: company.id,
    });
    moved.push({ ...before, status: b.to.status, placeId, updatedAt: new Date() });
  }
  audit('logistics.assets_moved', { actorId: company.id, count: moved.length, to: b.to.status, placeId: b.to.placeId ?? null });
  return { moved: await toAssets(moved), notFound };
}

export async function setCondition(company: Principal, code: string, b: { condition: AssetCondition; note?: string; gps?: Gps }) {
  const asset = await AssetModel.findOneAndUpdate({ $and: [scopeFor(company), { code }] }, { $set: { condition: b.condition } }, { returnDocument: 'after' }).lean();
  if (!asset) throw NOT_FOUND();
  await AssetEvent.create({ assetId: asset._id, ...scopeFor(company), type: 'condition', condition: b.condition, note: b.note ?? '', gps: b.gps ?? null, by: company.id });
  audit('logistics.asset_condition', { actorId: company.id, assetId: String(asset._id), condition: b.condition });
  return (await toAssets([asset]))[0];
}
