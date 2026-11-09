import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { Asset as AssetModel, type AssetDoc } from '@/models/Asset';
import { AssetRepair, type AssetRepairDoc } from '@/models/AssetRepair';
import { AssetEvent, type AssetEventDoc } from '@/models/AssetEvent';
import { LogisticsPlace, type LogisticsPlaceDoc } from '@/models/LogisticsPlace';
import { User } from '@/models/User';
import { newCode } from './codes';
import { linkToken } from './tokens';
import type { LoadSpec } from './sizes';
import {
  PLACE_FOR_STATUS,
  type Asset,
  type AssetCategory,
  type AssetCondition,
  type AssetEventView,
  type AssetSort,
  type AssetStatus,
  type Passport,
  type Place,
  type PlaceKind,
  type Repair,
  type Snapshot,
} from './schemas';

/**
 * THE scope rule of this module: a brand only ever sees its own places, equipment and history.
 * Every query ANDs this in; the owner always comes from the principal, never from the request.
 */
export const scopeFor = (company: Principal) => ({ companyId: new Types.ObjectId(company.id) });
export const NOT_FOUND = () => new HttpError(404, 'Not Found');

type Gps = { lat: number; lng: number; accuracy?: number };
type PlaceRef = { id: string; name: string; kind: PlaceKind } | null;

// ---- Mappers (keep in sync with the response schemas) ----

const ref = (p: Pick<LogisticsPlaceDoc, '_id' | 'name' | 'kind'> | undefined): PlaceRef => (p ? { id: String(p._id), name: p.name, kind: p.kind } : null);

/** Assets + their places in two queries (no N+1). */
export async function toAssets(rows: AssetDoc[]): Promise<Asset[]> {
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
    load: r.load ?? null,
    inRepair: r.inRepair ?? false,
    retiredAt: r.retiredAt ? r.retiredAt.toISOString() : null,
    updatedAt: r.updatedAt.toISOString(),
  }));
}

/** Repair files + their pieces, in two queries. */
export async function toRepairs(rows: AssetRepairDoc[]): Promise<Repair[]> {
  const assets = new Map((await AssetModel.find({ _id: { $in: rows.map((r) => r.assetId) } }, { code: 1, name: 1, category: 1 }).lean()).map((a) => [String(a._id), a]));
  return rows.flatMap((r) => {
    const a = assets.get(String(r.assetId));
    if (!a) return [];
    return [{
      id: String(r._id), code: a.code, name: a.name, category: a.category, status: r.status, problem: r.problem, photoId: r.photoId ? String(r.photoId) : null,
      repairer: r.repairer ?? '', costCents: r.costCents ?? null, note: r.note ?? '', orderId: r.orderId ? String(r.orderId) : null,
      openedAt: r.openedAt.toISOString(), closedAt: r.closedAt ? r.closedAt.toISOString() : null,
    }];
  });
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
    { $match: { ...scopeFor(company), retiredAt: null, placeId: { $in: rows.map((r) => r._id) } } },
    { $group: { _id: '$placeId', n: { $sum: 1 } } },
  ]);
  const n = new Map(counts.map((c) => [String(c._id), c.n]));
  return rows.map((r) => ({
    id: String(r._id),
    kind: r.kind,
    name: r.name,
    address: r.address ?? '',
    city: r.city ?? '',
    location: r.location ? { lat: r.location.lat, lng: r.location.lng } : null,
    archived: Boolean(r.archivedAt),
    assets: n.get(String(r._id)) ?? 0,
    countPath: r.kind === 'site' ? `/comptage/${linkToken('count', String(r._id), r.countLinkVersion ?? 0)}` : null,
  }));
}

type LatLng = { lat: number; lng: number };

export async function createPlace(company: Principal, b: { kind: PlaceKind; name: string; address?: string; city?: string; location?: LatLng | null }) {
  const row = await LogisticsPlace.create({ ...scopeFor(company), kind: b.kind, name: b.name, address: b.address ?? '', city: b.city ?? '', location: b.location ?? null });
  audit('logistics.place_created', { actorId: company.id, placeId: String(row._id), kind: b.kind });
  return (await listPlaces(company)).find((p) => p.id === String(row._id))!;
}

export async function updatePlace(company: Principal, id: string, b: { name?: string; address?: string; city?: string; location?: LatLng | null; archived?: boolean; newCountLink?: true }) {
  const own = { $and: [scopeFor(company), { _id: id }] };
  if (!(await LogisticsPlace.exists(own))) throw NOT_FOUND();
  if (b.archived && (await AssetModel.exists({ ...scopeFor(company), retiredAt: null, placeId: new Types.ObjectId(id) }))) {
    throw new HttpError(409, 'Move the equipment out of this place before archiving it', 'PLACE_NOT_EMPTY');
  }
  const { archived, newCountLink, ...fields } = b;
  await LogisticsPlace.updateOne(own, { $set: { ...fields, ...(archived !== undefined && { archivedAt: archived ? new Date() : null }) }, ...(newCountLink && { $inc: { countLinkVersion: 1 } }) }, { runValidators: true });
  audit('logistics.place_updated', { actorId: company.id, placeId: id, archived: archived ?? null, newCountLink: newCountLink ?? false });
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

export async function listAssets(company: Principal, q: { retired?: '1'; status?: AssetStatus; category?: AssetCategory; placeId?: string; q?: string; codes?: string[]; sort?: AssetSort }, limit = 200) {
  // Retired pieces only show when asked for: they are history, not equipment to manage.
  const filters: Record<string, unknown>[] = [scopeFor(company), { retiredAt: q.retired ? { $ne: null } : null }];
  if (q.status) filters.push({ status: q.status });
  if (q.category) filters.push({ category: q.category });
  if (q.placeId) filters.push({ placeId: new Types.ObjectId(q.placeId) });
  if (q.codes) filters.push({ code: { $in: q.codes } }); // exact pieces (labels to print), however old
  if (q.q) {
    const safe = q.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filters.push({ $or: [{ name: { $regex: safe, $options: 'i' } }, { code: q.q.toUpperCase() }] });
  }
  // ponytail: first 200 only, a cursor when a brand owns more equipment than fits a screen.
  const order: Record<AssetSort, Record<string, 1 | -1>> = { recent: { updatedAt: -1 }, name: { name: 1, code: 1 }, code: { code: 1 }, category: { category: 1, name: 1 }, value: { valueCents: -1, name: 1 } };
  const rows = await AssetModel.find({ $and: filters }).sort(order[q.sort ?? 'recent']).limit(limit).lean();
  return toAssets(rows);
}

/** How many pieces per status, for the summary tiles. */
export async function countByStatus(company: Principal) {
  const rows = await AssetModel.aggregate<{ _id: AssetStatus; n: number }>([{ $match: { ...scopeFor(company), retiredAt: null } }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  return Object.fromEntries(rows.map((r) => [r._id, r.n])) as Partial<Record<AssetStatus, number>>;
}

/** How far a brand got: drives the getting-started checklist. */
export async function progress(company: Principal) {
  const [depots, assets, moved] = await Promise.all([
    LogisticsPlace.exists({ ...scopeFor(company), kind: 'depot' }),
    AssetModel.exists(scopeFor(company)),
    AssetEvent.exists({ ...scopeFor(company), type: 'moved' }),
  ]);
  return { depot: Boolean(depots), assets: Boolean(assets), moved: Boolean(moved) };
}

/**
 * Everything the logistics pages show, in one answer, for the copy the phone keeps to work offline: every piece (retired
 * ones too), every place (archived ones too, for old history lines) and each piece's history, newest first.
 */
export async function getSnapshot(company: Principal): Promise<Snapshot> {
  // ponytail: capped (2000 pieces, 5000 history lines); page it if a brand ever outgrows that on one phone.
  const [rows, places, events, owner] = await Promise.all([
    AssetModel.find(scopeFor(company)).sort({ updatedAt: -1 }).limit(2000).lean(),
    listPlaces(company, { includeArchived: true }),
    AssetEvent.find(scopeFor(company)).sort({ at: -1, _id: -1 }).limit(5000).lean(),
    User.findById(company.id, { name: 1 }).lean(),
  ]);
  const assets = await toAssets(rows);
  const codeById = new Map(rows.map((r) => [String(r._id), r.code]));
  const views = await toEvents(events);
  const history: Record<string, AssetEventView[]> = {};
  events.forEach((e, i) => {
    const code = codeById.get(String(e.assetId));
    if (code) (history[code] ??= []).push(views[i]);
  });
  return { at: new Date().toISOString(), user: { name: owner?.name ?? '' }, assets, places, history };
}

/** A piece by its exact code (search box, USB scanner), or null. */
export async function findCode(company: Principal, code: string) {
  return AssetModel.exists({ $and: [scopeFor(company), { code }] });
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
  const [events, repairs] = await Promise.all([
    AssetEvent.find({ $and: [scopeFor(company), { assetId: asset._id }] }).sort({ at: -1, _id: -1 }).limit(200).lean(),
    AssetRepair.find({ $and: [scopeFor(company), { assetId: asset._id }] }).sort({ openedAt: -1 }).limit(50).lean(),
  ]);
  const [view] = await toAssets([asset]);
  return { asset: view, events: await toEvents(events), repairs: await toRepairs(repairs) };
}

/**
 * One scan session: every listed piece goes to the same destination. Each piece is updated atomically and gets its
 * passport line, tagged with the session's `batchId` (so it can be undone). Codes that are not the caller's come back in
 * `notFound`, never as an error that would tell them apart; retired pieces stay where they are, in `retired`.
 * Sending a `batchId` that was already saved (a session re-sent after being offline) changes nothing.
 */
export async function moveAssets(
  company: Principal,
  b: { batchId?: string; codes: string[]; to: { status: AssetStatus; placeId?: string }; note?: string; gps?: Gps },
) {
  // ponytail: check-then-write, two identical sessions sent at the very same instant could both apply; a unique index
  // on (companyId, batchId, assetId) if that ever matters.
  if (b.batchId && (await AssetEvent.exists({ ...scopeFor(company), batchId: b.batchId }))) {
    return { batchId: b.batchId, moved: [], notFound: [], retired: [], alreadyApplied: true };
  }
  if (b.to.placeId) await usablePlace(company, b.to.placeId, PLACE_FOR_STATUS[b.to.status]);
  const batch = b.batchId ?? randomUUID();
  const placeId = b.to.placeId ? new Types.ObjectId(b.to.placeId) : null;
  const moved: AssetDoc[] = [];
  const notFound: string[] = [];
  const retired: string[] = [];
  // ponytail: one update per piece (≤ 100), sequential; a bulkWrite if scan sessions get much bigger.
  for (const code of [...new Set(b.codes)]) {
    const before = await AssetModel.findOneAndUpdate(
      { $and: [scopeFor(company), { code, retiredAt: null }] },
      { $set: { status: b.to.status, placeId } },
      { returnDocument: 'before' },
    ).lean();
    if (!before) {
      (await AssetModel.exists({ $and: [scopeFor(company), { code }] }) ? retired : notFound).push(code);
      continue;
    }
    await AssetEvent.create({
      assetId: before._id,
      ...scopeFor(company),
      type: 'moved',
      batchId: batch,
      from: { status: before.status, placeId: before.placeId ?? null },
      to: { status: b.to.status, placeId },
      note: b.note ?? '',
      gps: b.gps ?? null,
      by: company.id,
    });
    moved.push({ ...before, status: b.to.status, placeId, updatedAt: new Date() });
  }
  audit('logistics.assets_moved', { actorId: company.id, batchId: batch, count: moved.length, to: b.to.status, placeId: b.to.placeId ?? null });
  return { batchId: batch, moved: await toAssets(moved), notFound, retired, alreadyApplied: false };
}

/** How long a scan session can be undone. */
export const UNDO_WINDOW_MS = 15 * 60 * 1000;
export const undoExpired = (sessionAt: Date, now = new Date()) => now.getTime() - sessionAt.getTime() > UNDO_WINDOW_MS;

/**
 * Undo a scan session: each piece goes back where it came from, if nothing happened to it since (its latest passport
 * line is still this session's move) and it was not retired. Others are left as they are, in `skipped`.
 */
export async function undoMoves(company: Principal, batchId: string) {
  const events = await AssetEvent.find({ $and: [scopeFor(company), { batchId, type: 'moved' }] }).lean();
  if (!events.length) throw NOT_FOUND();
  if (undoExpired(events.reduce((min, e) => (e.at < min ? e.at : min), events[0].at))) {
    throw new HttpError(409, 'This move is too old to be undone', 'UNDO_EXPIRED');
  }
  const reverted: AssetDoc[] = [];
  const skippedIds: Types.ObjectId[] = [];
  for (const e of events) {
    const latest = await AssetEvent.findOne({ assetId: e.assetId }, { _id: 1 }).sort({ at: -1, _id: -1 }).lean();
    const back = { status: e.from!.status, placeId: e.from!.placeId ?? null };
    const asset = latest && String(latest._id) === String(e._id)
      ? await AssetModel.findOneAndUpdate(
          { $and: [scopeFor(company), { _id: e.assetId, retiredAt: null, status: e.to!.status, placeId: e.to!.placeId ?? null }] },
          { $set: back },
          { returnDocument: 'after' },
        ).lean()
      : null;
    if (!asset) {
      skippedIds.push(e.assetId);
      continue;
    }
    await AssetEvent.create({ assetId: asset._id, ...scopeFor(company), type: 'undone', from: e.to, to: back, by: company.id });
    reverted.push(asset);
  }
  const skipped = skippedIds.length ? (await AssetModel.find({ _id: { $in: skippedIds } }, { code: 1 }).lean()).map((a) => a.code) : [];
  audit('logistics.moves_undone', { actorId: company.id, batchId, reverted: reverted.length, skipped: skipped.length });
  return { reverted: await toAssets(reverted), skipped };
}

/** Rename, recategorise, revalue or annotate a piece (not its place or condition: those have their own history lines). */
export async function updateAsset(company: Principal, code: string, b: { name?: string; category?: AssetCategory; valueCents?: number | null; note?: string; load?: LoadSpec | null }) {
  const asset = await AssetModel.findOneAndUpdate({ $and: [scopeFor(company), { code, retiredAt: null }] }, { $set: b }, { returnDocument: 'after', runValidators: true }).lean();
  if (!asset) throw NOT_FOUND();
  audit('logistics.asset_updated', { actorId: company.id, assetId: String(asset._id), fields: Object.keys(b) });
  return (await toAssets([asset]))[0];
}

/** Retire a piece from the fleet for good: it leaves its place and is never moved again, its passport stays. */
export async function retireAsset(company: Principal, code: string, b: { note?: string }) {
  const before = await AssetModel.findOneAndUpdate(
    { $and: [scopeFor(company), { code, retiredAt: null }] },
    { $set: { retiredAt: new Date(), placeId: null } },
    { returnDocument: 'before' },
  ).lean();
  if (!before) {
    if (await AssetModel.exists({ $and: [scopeFor(company), { code }] })) throw new HttpError(409, 'Already retired', 'ALREADY_RETIRED');
    throw NOT_FOUND();
  }
  await AssetEvent.create({ assetId: before._id, ...scopeFor(company), type: 'retired', from: { status: before.status, placeId: before.placeId ?? null }, note: b.note ?? '', by: company.id });
  audit('logistics.asset_retired', { actorId: company.id, assetId: String(before._id) });
  const after = await AssetModel.findById(before._id).lean();
  return (await toAssets([after!]))[0];
}

export async function setCondition(company: Principal, code: string, b: { condition: AssetCondition; note?: string; gps?: Gps; batchId?: string }) {
  // A report made offline and sent again (flaky connection): already saved, the piece comes back as it is.
  if (b.batchId && (await AssetEvent.exists({ $and: [scopeFor(company), { batchId: b.batchId }] }))) {
    const saved = await AssetModel.findOne({ $and: [scopeFor(company), { code }] }).lean();
    if (!saved) throw NOT_FOUND();
    return (await toAssets([saved]))[0];
  }
  const asset = await AssetModel.findOneAndUpdate({ $and: [scopeFor(company), { code, retiredAt: null }] }, { $set: { condition: b.condition } }, { returnDocument: 'after' }).lean();
  if (!asset) throw NOT_FOUND();
  await AssetEvent.create({ assetId: asset._id, ...scopeFor(company), type: 'condition', condition: b.condition, note: b.note ?? '', gps: b.gps ?? null, batchId: b.batchId ?? null, by: company.id });
  audit('logistics.asset_condition', { actorId: company.id, assetId: String(asset._id), condition: b.condition });
  return (await toAssets([asset]))[0];
}
