import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { Role } from '../auth/roles';
import { HttpError } from '../http/errors';
import { Asset as AssetModel } from '@/models/Asset';
import { LogisticsOrder } from '@/models/LogisticsOrder';
import { LogisticsPlace } from '@/models/LogisticsPlace';
import { LogisticsTour, type LogisticsTourDoc } from '@/models/LogisticsTour';
import { moveAssets, NOT_FOUND, scopeFor } from './assets';
import type { DriverPath, DriverTour, LoadInput, Tour, TourPath } from './delivery-schemas';
import { placeBrief, type PlaceBrief } from './orders';
import { roadRoute } from './road';
import { outBatch, saveMoves } from './supplies';
import { loadOf } from './sizes';
import type { Cargo } from './vehicles';
import { etas, planRoute, routeKm, type LatLng } from './route-plan';
import { linkId, linkToken, verifyLink } from './tokens';

/**
 * Lot 2: delivery runs. One vehicle, one driver, one day, ready orders from one depot; the stops are put in the order that
 * drives the least. The driver follows the run from a link without an account (`/livraison/<token>`): the token is the
 * whole authority, and only opens this run.
 */

const day = (d: Date) => d.toISOString().slice(0, 10);

/** The brand a link belongs to, as the "who" of the history lines it writes (the note says it was the driver). */
export const asCompany = (companyId: Types.ObjectId | string): Principal => ({
  id: String(companyId), email: '', role: Role.COMPANY, sessionId: '', isHired: true, mustChangePassword: false,
});

async function toTours(rows: LogisticsTourDoc[]): Promise<Tour[]> {
  const orderIds = rows.flatMap((t) => t.stops.map((s) => s.orderId));
  const orders = await LogisticsOrder.find({ _id: { $in: orderIds } }, { number: 1, status: 1, siteId: 1, picked: 1 }).lean();
  const placeIds = [...new Set([...rows.map((t) => String(t.depotId)), ...orders.map((o) => String(o.siteId))])];
  const places = new Map((await LogisticsPlace.find({ _id: { $in: placeIds } }).lean()).map((p) => [String(p._id), placeBrief(p)]));
  const order = new Map(orders.map((o) => [String(o._id), o]));
  const none: PlaceBrief = { id: '', name: '', kind: 'site', address: '', city: '', location: null };

  return rows.map((t) => {
    const depot = places.get(String(t.depotId)) ?? none;
    const stops = [...t.stops].sort((a, b) => a.seq - b.seq).flatMap((s) => {
      const o = order.get(String(s.orderId));
      return o ? [{ s, o, site: places.get(String(o.siteId)) ?? none }] : [];
    });
    const done = (o: (typeof stops)[number]) => Boolean(o.s.arrivedAt) || o.o.status === 'delivered' || o.o.status === 'delivered_issues';
    // Arrival estimates only while the run is on, from the last position (or the depot before the first one).
    const from = t.position ?? depot.location;
    const eta = t.status === 'started' && from ? etas(from, t.position?.at ?? new Date(), stops.map((x) => ({ id: String(x.o._id), location: x.site.location, done: done(x) }))) : new Map();
    return {
      id: String(t._id),
      kind: t.kind ?? 'delivery',
      date: day(t.date),
      status: t.status,
      depot,
      vehicle: t.vehicle,
      cargo: t.cargo ? { model: t.cargo.model ?? null, l: t.cargo.l, w: t.cargo.w, h: t.cargo.h } : null,
      driverName: t.driverName,
      driverPhone: t.driverPhone ?? '',
      stops: stops.map(({ s, o, site }) => ({
        orderId: String(o._id), number: o.number, seq: s.seq, status: o.status, site, pieces: o.picked.length,
        arrivedAt: s.arrivedAt ? s.arrivedAt.toISOString() : null, eta: eta.get(String(o._id))?.toISOString() ?? null,
      })),
      unpinned: stops.filter((x) => !x.site.location).map((x) => String(x.o._id)),
      distanceKm: t.distanceKm,
      position: t.position ? { lat: t.position.lat, lng: t.position.lng, accuracy: t.position.accuracy ?? null, heading: t.position.heading ?? null, speed: t.position.speed ?? null, at: t.position.at.toISOString() } : null,
      costCents: t.costCents ?? null,
    };
  });
}

async function findTour(company: Principal, id: string) {
  const tour = await LogisticsTour.findOne({ $and: [scopeFor(company), { _id: id }] }).lean();
  if (!tour) throw NOT_FOUND();
  return tour;
}

export const getTour = async (company: Principal, id: string) => (await toTours([await findTour(company, id)]))[0];

export async function listTours(company: Principal) {
  // ponytail: latest 100 runs; paging when a brand plans more.
  return toTours(await LogisticsTour.find(scopeFor(company)).sort({ date: -1, createdAt: -1 }).limit(100).lean());
}

/** Stops of these orders in driving order, from the depot. */
async function plan(depotId: Types.ObjectId | string, orderIds: (Types.ObjectId | string)[]) {
  const orders = await LogisticsOrder.find({ _id: { $in: orderIds } }, { siteId: 1 }).lean();
  const places = new Map((await LogisticsPlace.find({ _id: { $in: [depotId, ...orders.map((o) => o.siteId)] } }).lean()).map((p) => [String(p._id), p]));
  const loc = (id: unknown) => places.get(String(id))?.location ?? null;
  const route = planRoute(loc(depotId), orders.map((o) => ({ id: String(o._id), location: loc(o.siteId) })));
  return { stops: route.order.map((orderId, i) => ({ orderId: new Types.ObjectId(orderId), seq: i + 1, arrivedAt: null })), distanceKm: route.distanceKm };
}

export async function createTour(company: Principal, b: { date: string; depotId: string; vehicle: string; cargo?: Cargo; driverName: string; driverPhone?: string; orderIds: string[] }) {
  const depot = await LogisticsPlace.findOne({ $and: [scopeFor(company), { _id: b.depotId, kind: 'depot', archivedAt: null }] }).lean();
  if (!depot) throw new HttpError(400, 'depotId: must be one of your depots');
  const ids = [...new Set(b.orderIds)];
  const orders = await LogisticsOrder.find({ $and: [scopeFor(company), { _id: { $in: ids } }] }).lean();
  if (orders.length !== ids.length) throw new HttpError(400, 'orderIds: not all are your orders');
  const bad = orders.find((o) => o.status !== 'ready' || o.tourId || String(o.depotId) !== b.depotId);
  if (bad) throw new HttpError(409, `Order ${bad.number} is not ready in this depot, or is already on a run`, 'ORDER_NOT_READY');

  const kinds = new Set(orders.map((o) => o.kind ?? 'delivery'));
  if (kinds.size > 1) throw new HttpError(409, 'A run either delivers or brings back, not both', 'MIXED_RUN');

  const { stops, distanceKm } = await plan(depot._id, ids);
  const tour = await LogisticsTour.create({
    ...scopeFor(company), kind: [...kinds][0], date: new Date(`${b.date}T00:00:00.000Z`), depotId: depot._id, vehicle: b.vehicle, cargo: b.cargo ?? null, driverName: b.driverName, driverPhone: b.driverPhone ?? '', stops, distanceKm,
  });
  await LogisticsOrder.updateMany({ _id: { $in: ids } }, { $set: { tourId: tour._id } });
  audit('logistics.tour_created', { actorId: company.id, tourId: String(tour._id), stops: stops.length });
  return getTour(company, String(tour._id));
}

/** The run leaves the depot: every picked piece goes "in transit" to its site, one history line each. A return run's pieces wait on site until the driver loads them. */
async function start(company: Principal, tour: LogisticsTourDoc, by: string) {
  if (tour.status !== 'planned') throw new HttpError(409, 'This run has already started', 'TOUR_STARTED');
  const orders = await LogisticsOrder.find({ _id: { $in: tour.stops.map((s) => s.orderId) } }).lean();
  const notReady = orders.find((o) => o.status !== 'ready');
  if (notReady) throw new HttpError(409, `Order ${notReady.number} is not ready`, 'ORDER_NOT_READY');
  if (tour.kind !== 'return') {
    for (const o of orders) {
      const codes = (await AssetModel.find({ _id: { $in: o.picked } }, { code: 1 }).lean()).map((a) => a.code);
      await moveAssets(company, { batchId: `tour:${tour._id}:${o._id}`, codes, to: { status: 'transit', placeId: String(o.siteId) }, note: `Tournée ${o.number}, ${tour.vehicle} (${by})` });
      // The consumables set aside leave the depot's stock (lot 5); they enter the site's when counted there.
      await saveMoves(o.companyId, (o.supplies ?? []).filter((s) => s.prepared > 0).map((s) => ({
        consumableId: s.consumableId, placeId: o.depotId, type: 'out' as const, quantity: s.prepared, batchId: outBatch(o._id, s.consumableId), by, orderId: o._id, note: `Tournée ${o.number}`,
      })));
    }
    await LogisticsOrder.updateMany({ _id: { $in: orders.map((o) => o._id) } }, { $set: { status: 'in_transit' } });
  }
  await LogisticsTour.updateOne({ _id: tour._id }, { $set: { status: 'started' } });
  audit('logistics.tour_started', { actorId: company.id, tourId: String(tour._id) });
}

export async function updateTour(
  company: Principal,
  id: string,
  b: { vehicle?: string; cargo?: Cargo | null; driverName?: string; driverPhone?: string; costCents?: number | null; orderIds?: string[]; action?: 'optimize' | 'start' | 'finish' },
) {
  const tour = await findTour(company, id);
  const $set: Record<string, unknown> = {};
  if (b.vehicle) $set.vehicle = b.vehicle;
  if (b.cargo !== undefined) $set.cargo = b.cargo;
  if (b.driverName) $set.driverName = b.driverName;
  if (b.driverPhone !== undefined) $set.driverPhone = b.driverPhone;

  if (b.orderIds || b.action === 'optimize') {
    if (tour.status !== 'planned') throw new HttpError(409, 'The stops of a run on the road stay as they are', 'TOUR_STARTED');
    const current = tour.stops.map((s) => String(s.orderId));
    if (b.orderIds) {
      if (b.orderIds.length !== current.length || !b.orderIds.every((o) => current.includes(o))) throw new HttpError(400, 'orderIds: must be the same stops, in a new order');
      $set.stops = b.orderIds.map((orderId, i) => ({ orderId: new Types.ObjectId(orderId), seq: i + 1, arrivedAt: null }));
      const orders = new Map((await LogisticsOrder.find({ _id: { $in: b.orderIds } }, { siteId: 1 }).lean()).map((o) => [String(o._id), o.siteId]));
      const places = new Map((await LogisticsPlace.find({ _id: { $in: [tour.depotId, ...orders.values()] } }).lean()).map((p) => [String(p._id), p.location ?? null]));
      $set.distanceKm = routeKm(places.get(String(tour.depotId)) ?? null, b.orderIds.map((o) => places.get(String(orders.get(o))) ?? null));
    } else {
      Object.assign($set, await plan(tour.depotId, current));
    }
  }

  if (b.costCents !== undefined) {
    $set.costCents = b.costCents;
    // Each order carries its share: what the campaign budget (module 2) will read.
    // Equal shares in whole cents; the cents left go one each to the first stops, so the shares add up to the cost.
    const n = tour.stops.length;
    const base = b.costCents === null || !n ? null : Math.floor(b.costCents / n);
    for (const [i, s] of [...tour.stops].sort((x, y) => x.seq - y.seq).entries()) {
      const share = base === null ? null : base + (i < b.costCents! - base * n ? 1 : 0);
      await LogisticsOrder.updateOne({ _id: s.orderId }, { $set: { costCents: share } });
    }
  }
  if (Object.keys($set).length) await LogisticsTour.updateOne({ _id: tour._id }, { $set });

  if (b.action === 'start') await start(company, { ...tour, ...($set as Partial<LogisticsTourDoc>) }, 'marque');
  if (b.action === 'finish') {
    if (tour.status !== 'started') throw new HttpError(409, 'Only a run on the road can be finished', 'TOUR_NOT_STARTED');
    await LogisticsTour.updateOne({ _id: tour._id }, { $set: { status: 'done' } });
  }
  return getTour(company, id);
}

/** A new driver link; the previous one stops working. */
export async function driverLink(company: Principal, id: string) {
  const tour = await LogisticsTour.findOneAndUpdate({ $and: [scopeFor(company), { _id: id }] }, { $inc: { linkVersion: 1 } }, { returnDocument: 'after' }).lean();
  if (!tour) throw NOT_FOUND();
  audit('logistics.tour_link', { actorId: company.id, tourId: id });
  return { path: `/livraison/${linkToken('driver', id, tour.linkVersion)}` };
}

// ---- The driver's side: the link is the only authority ----

const LINK_DAYS = 2; // the run's day and the next one

/** The run a driver link opens, or 404 (bad, replaced) / 410 (out of date). */
export async function tourFromLink(token: string) {
  const tour = await LogisticsTour.findById(linkId(token)).lean();
  if (!tour || !verifyLink('driver', token, tour.linkVersion)) throw NOT_FOUND();
  if (Date.now() > tour.date.getTime() + LINK_DAYS * 86_400_000) throw new HttpError(410, 'This link is out of date', 'LINK_EXPIRED');
  return tour;
}

export async function driverView(token: string): Promise<DriverTour> {
  const tour = await tourFromLink(token);
  const [view] = await toTours([tour]);
  // The driver sees the run, not what it costs or the phone number the brand keeps for them.
  const rest: Omit<Tour, 'costCents' | 'driverPhone'> & Partial<Tour> = { ...view };
  delete rest.costCents;
  delete rest.driverPhone;
  // A return is checked at the depot, not by the driver at the stop.
  const receivable = (s: Tour['stops'][number]) => view.kind === 'delivery' && ['in_transit', 'ready', 'delivered', 'delivered_issues'].includes(s.status);
  return { ...rest, stops: view.stops.map((s) => ({ ...s, receptionPath: receivable(s) ? `/reception/${linkToken('reception', s.orderId)}` : null })) };
}

export async function driverStart(token: string) {
  const tour = await tourFromLink(token);
  await start(asCompany(tour.companyId), tour, `chauffeur ${tour.driverName}`);
  return driverView(token);
}

export async function driverPosition(token: string, p: { lat: number; lng: number; accuracy?: number; heading?: number; speed?: number }) {
  const tour = await tourFromLink(token);
  if (tour.status !== 'started') throw new HttpError(409, 'Start the run first', 'TOUR_NOT_STARTED');
  const position = { lat: p.lat, lng: p.lng, accuracy: p.accuracy ?? null, heading: p.heading ?? null, speed: p.speed ?? null, at: new Date() };
  await LogisticsTour.updateOne({ _id: tour._id }, { $set: { position } });
  return { ok: true };
}

export async function driverArrived(token: string, orderId: string) {
  const tour = await tourFromLink(token);
  const res = await LogisticsTour.updateOne({ _id: tour._id, 'stops.orderId': new Types.ObjectId(orderId) }, { $set: { 'stops.$.arrivedAt': new Date() } });
  if (!res.matchedCount) throw NOT_FOUND();
  return driverView(token);
}

/** Lot 6: on a return run, the pieces of a stop are in the van: they are on their way to the depot. Sent twice, once. */
export async function driverLoaded(token: string, orderId: string) {
  const tour = await tourFromLink(token);
  if (tour.kind !== 'return') throw new HttpError(409, 'Only a return run loads at its stops', 'NOT_A_RETURN_RUN');
  if (tour.status !== 'started') throw new HttpError(409, 'Start the run first', 'TOUR_NOT_STARTED');
  if (!tour.stops.some((s) => String(s.orderId) === orderId)) throw NOT_FOUND();
  const order = await LogisticsOrder.findById(orderId).lean();
  if (!order) throw NOT_FOUND();
  if (order.status === 'ready') {
    const codes = (await AssetModel.find({ _id: { $in: order.picked } }, { code: 1 }).lean()).map((a) => a.code);
    await moveAssets(asCompany(tour.companyId), { batchId: `load:${tour._id}:${order._id}`, codes, to: { status: 'transit', placeId: String(order.depotId) }, note: `Retour ${order.number}, ${tour.vehicle} (chauffeur ${tour.driverName})` });
    await LogisticsOrder.updateOne({ _id: order._id }, { $set: { status: 'in_transit' } });
  }
  await LogisticsTour.updateOne({ _id: tour._id, stops: { $elemMatch: { orderId: order._id, arrivedAt: null } } }, { $set: { 'stops.$.arrivedAt': new Date() } });
  return driverView(token);
}

// ---- Paths along the roads (live map, driver guidance) ----

/** The stops of a run in order with their place and whether they are done; the first not done is "next". */
async function stopsOf(tour: LogisticsTourDoc) {
  const [view] = await toTours([tour]);
  const done = (s: Tour['stops'][number]) => Boolean(s.arrivedAt) || s.status === 'delivered' || s.status === 'delivered_issues';
  return { view, next: view.stops.find((s) => !done(s)) ?? null };
}

/** For the driver: from where they are (or the last position, or the depot) to the next stop not delivered yet. */
export async function driverPath(token: string, from?: LatLng): Promise<DriverPath> {
  const tour = await tourFromLink(token);
  const { view, next } = await stopsOf(tour);
  const start = from ?? view.position ?? view.depot.location;
  const stop = next ? { orderId: next.orderId, number: next.number, name: next.site.name, location: next.site.location } : null;
  return { road: start && stop?.location ? await roadRoute([start, stop.location]) : null, stop };
}

/** For the brand: the whole run along the roads, and what is left from the last position while it is on the road. */
export async function tourPath(company: Principal, id: string): Promise<TourPath> {
  const { view, next } = await stopsOf(await findTour(company, id));
  const points = [view.depot.location, ...view.stops.map((s) => s.site.location)].filter((p): p is LatLng => p !== null);
  const [full, remaining] = await Promise.all([
    points.length > 1 ? roadRoute(points) : null,
    view.status === 'started' && view.position && next?.site.location ? roadRoute([view.position, next.site.location]) : null,
  ]);
  return { full, remaining };
}

// ---- Load plan (lot 3) ----

/** The van and every piece the run carries, each with its stop and size: what the load plan is made from. */
async function loadInput(tour: LogisticsTourDoc): Promise<LoadInput> {
  const orders = await LogisticsOrder.find({ _id: { $in: tour.stops.map((s) => s.orderId) } }, { picked: 1 }).lean();
  const seq = new Map(tour.stops.map((s) => [String(s.orderId), s.seq]));
  const stopOf = new Map(orders.flatMap((o) => o.picked.map((a) => [String(a), seq.get(String(o._id)) ?? 0] as const)));
  const assets = await AssetModel.find({ _id: { $in: [...stopOf.keys()] }, companyId: tour.companyId }, { code: 1, name: 1, category: 1, load: 1 }).lean();
  return {
    kind: tour.kind ?? 'delivery',
    cargo: tour.cargo ? { model: tour.cargo.model ?? null, l: tour.cargo.l, w: tour.cargo.w, h: tour.cargo.h } : null,
    items: assets.map((a) => ({ code: a.code, name: a.name, category: a.category, stop: stopOf.get(String(a._id)) ?? 0, load: loadOf(a) })),
  };
}

export const tourLoad = async (company: Principal, id: string) => loadInput(await findTour(company, id));
export const driverLoad = async (token: string) => loadInput(await tourFromLink(token));
