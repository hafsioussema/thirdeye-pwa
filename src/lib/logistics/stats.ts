import type { Order, Tour } from './delivery-schemas';
import { returnable } from './returns';
import type { Asset, AssetStatus, Repair } from './schemas';
import { forecastAll } from './supply-forecast';
import type { Supply, SupplyMove } from './supply-schemas';

// Lot 8: the logistics dashboard. Pure (no server import): it runs on what the pages already have, online and on the
// offline copy, so changing the period is instant. Amounts in TND cents, days as "YYYY-MM-DD".

/** What the numbers need from a history line (the page sends no notes, names or positions). */
export type StatsEvent = { at: string; type: string; from: { status: AssetStatus } | null; to: { status: AssetStatus } | null };
/** `supplies` and `supplyMoves` (lot 5) are absent from a copy saved before them. */
export type StatsInput = { assets: Asset[]; orders: Order[]; tours: Tour[]; repairs: Repair[]; history: Record<string, StatsEvent[]>; supplies?: Supply[]; supplyMoves?: SupplyMove[] };

/** The history as the page sends it: dates and places of status only, no notes, names or positions. */
export const statsHistory = (history: Record<string, StatsEvent[]>): StatsInput['history'] =>
  Object.fromEntries(Object.entries(history).map(([code, events]) => [code, events.map(({ at, type, from, to }) => ({ at, type, from: from && { status: from.status }, to: to && { status: to.status } }))]));

export const PERIODS = ['30', '90', '365', 'all'] as const;
export type Period = (typeof PERIODS)[number];
export const periodFrom = (p: Period, today: string) => {
  if (p === 'all') return null;
  return new Date(Date.parse(`${today}T00:00:00.000Z`) - (Number(p) - 1) * 86_400_000).toISOString().slice(0, 10);
};

export type Alert = { key: 'toCollect' | 'oldRepairs' | 'unplanned' | 'toCheck' | 'missing' | 'stockout'; count: number; href: string };
export type LogisticsStats = ReturnType<typeof logisticsStats>;

const STALE_REPAIR_DAYS = 14;
const dayOf = (iso: string) => iso.slice(0, 10);
const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00.000Z`) + n * 86_400_000).toISOString().slice(0, 10);
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);

/** Share of a piece's time on site within [start, end], in ms: its moves, oldest first, cut to the period. */
function onSite(asset: Asset, events: StatsEvent[], start: number, end: number) {
  const moves = events.filter((e) => e.to).sort((a, b) => a.at.localeCompare(b.at));
  const born = moves[0]?.type === 'created' ? Date.parse(moves[0].at) : -Infinity;
  const from = Math.max(start, born);
  if (!Number.isFinite(from) || from >= end) return { site: 0, total: 0 };
  // Where it was when the period began: the last move before it, else where the first move took it from, else now.
  const before = moves.filter((e) => Date.parse(e.at) <= from).at(-1);
  let status = before?.to?.status ?? moves[0]?.from?.status ?? (moves.length ? 'depot' : asset.status);
  let at = from;
  let site = 0;
  for (const e of moves) {
    const t = Date.parse(e.at);
    if (t <= from || t >= end) continue;
    if (status === 'site') site += t - at;
    status = e.to!.status;
    at = t;
  }
  if (status === 'site') site += end - at;
  return { site, total: end - from };
}

/** Everything the dashboard shows. `from` null: since the beginning. Alerts and "today" figures ignore the period. */
export function logisticsStats({ assets, orders, tours, repairs: allRepairs, history, supplies, supplyMoves }: StatsInput, from: string | null, today: string) {
  const repairs = allRepairs ?? [];
  const within = (day: string) => (!from || day >= from) && day <= today;
  const live = assets.filter((a) => !a.retiredAt);
  const collect = returnable(orders, today);

  // Fleet
  const byStatus = (['depot', 'transit', 'site', 'maintenance', 'lost'] as const).map((status) => ({ status, count: live.filter((a) => a.status === status).length }));
  const fleetValue = live.reduce((n, a) => n + (a.valueCents ?? 0), 0);

  // Use: time on site over the time the fleet existed in the period
  const start = from ? Date.parse(`${from}T00:00:00.000Z`) : -Infinity;
  const end = Date.parse(`${today}T23:59:59.999Z`);
  let onSiteMs = 0;
  let totalMs = 0;
  for (const a of live) {
    const { site, total } = onSite(a, history[a.code] ?? [], start, end);
    onSiteMs += site;
    totalMs += total;
  }

  // Tied up: each piece once, under what holds it
  const overdue = new Set(collect.filter((r) => r.ended).flatMap((r) => r.pieces.map((a) => a.code)));
  const reason = (a: Asset) => (a.status === 'lost' ? 'lost' : a.inRepair || a.status === 'maintenance' ? 'repair' : overdue.has(a.code) ? 'overdue' : null);
  const tied = live.flatMap((a) => { const r = reason(a); return r ? [{ asset: a, reason: r }] : []; });
  const tiedOf = (r: string) => { const l = tied.filter((t) => t.reason === r); return { count: l.length, valueCents: l.reduce((n, t) => n + (t.asset.valueCents ?? 0), 0) }; };

  // Costs per month and kind; a piece found again is not a loss any more
  const lostOn = (a: Asset) => (history[a.code] ?? []).filter((e) => e.to?.status === 'lost').map((e) => e.at).sort().at(-1) ?? a.updatedAt;
  const costs = [
    ...tours.flatMap((t) => (t.costCents ? [{ kind: 'transport' as const, day: t.date, cents: t.costCents }] : [])),
    ...repairs.flatMap((r) => (r.costCents ? [{ kind: 'repair' as const, day: dayOf(r.openedAt), cents: r.costCents }] : [])),
    ...live.flatMap((a) => (a.status === 'lost' && a.valueCents ? [{ kind: 'loss' as const, day: dayOf(lostOn(a)), cents: a.valueCents }] : [])),
  ].filter((c) => within(c.day));
  const months = costs.map((c) => c.day.slice(0, 7)).sort();
  const monthly: { month: string; transport: number; repair: number; loss: number }[] = [];
  for (let m = months[0]; m && m <= months.at(-1)!; m = addDay(`${m}-28`, 7).slice(0, 7)) {
    const of = (kind: string) => costs.filter((c) => c.kind === kind && c.day.startsWith(m)).reduce((n, c) => n + c.cents, 0);
    monthly.push({ month: m, transport: of('transport'), repair: of('repair'), loss: of('loss') });
  }
  const totalOf = (kind: string) => costs.filter((c) => c.kind === kind).reduce((n, c) => n + c.cents, 0);

  // Stores: their share of the transport, and repairs that came back from them
  const siteOf = new Map(orders.map((o) => [o.id, o.site.name]));
  const perStore = new Map<string, number>();
  const addTo = (name: string | undefined, cents: number) => { if (name) perStore.set(name, (perStore.get(name) ?? 0) + cents); };
  for (const o of orders) if (o.costCents && within(o.tour?.date ?? o.from)) addTo(o.site.name, o.costCents);
  for (const r of repairs) if (r.costCents && r.orderId && within(dayOf(r.openedAt))) addTo(siteOf.get(r.orderId), r.costCents);
  const stores = [...perStore].map(([name, cents]) => ({ name, cents })).sort((a, b) => b.cents - a.cents).slice(0, 5);

  // Quality of what was received in the period
  const received = orders.filter((o) => o.reception && within(dayOf(o.reception.at)));
  const deliveries = received.filter((o) => (o.kind ?? 'delivery') === 'delivery');
  const clean = deliveries.filter((o) => o.status === 'delivered').length;
  const late = deliveries.filter((o) => dayOf(o.reception!.at) > o.from).length;
  const incidents = received.flatMap((o) => o.incidents);
  const incidentsOf = (type: string) => incidents.filter((i) => i.type === type).length;

  // Pieces repaired the most
  const perPiece = new Map<string, { code: string; name: string; files: number; cents: number }>();
  for (const r of repairs.filter((x) => within(dayOf(x.openedAt)))) {
    const p = perPiece.get(r.code) ?? { code: r.code, name: r.name, files: 0, cents: 0 };
    perPiece.set(r.code, { ...p, files: p.files + 1, cents: p.cents + (r.costCents ?? 0) });
  }
  const watch = [...perPiece.values()].sort((a, b) => b.files - a.files || b.cents - a.cents).slice(0, 5);

  // Alerts: what needs doing now, each with where to do it
  const staleBefore = addDay(today, -STALE_REPAIR_DAYS);
  const lostTrack = orders.flatMap((o) => o.incidents.filter((i) => i.type === 'missing' && o.picked.some((a) => a.code === i.code && a.status !== 'lost' && a.status !== 'depot' && !a.retiredAt)).map(() => o.id));
  const alerts: Alert[] = [
    { key: 'toCollect' as const, count: collect.filter((r) => r.ended).length, href: '/app/logistique/retours' },
    { key: 'toCheck' as const, count: orders.filter((o) => o.kind === 'return' && o.status === 'in_transit').length, href: '/app/logistique/retours' },
    { key: 'unplanned' as const, count: orders.filter((o) => (o.kind ?? 'delivery') === 'delivery' && o.status === 'ready' && !o.tour && o.from <= addDay(today, 1)).length, href: '/app/logistique/tournees' },
    { key: 'oldRepairs' as const, count: repairs.filter((r) => (r.status === 'todo' || r.status === 'at_repairer') && dayOf(r.openedAt) < staleBefore).length, href: '/app/logistique/reparations' },
    { key: 'missing' as const, count: lostTrack.length, href: lostTrack[0] ? `/app/logistique/commandes/${lostTrack[0]}` : '/app/logistique/commandes' },
    { key: 'stockout' as const, count: forecastAll(supplies ?? [], supplyMoves ?? [], orders, today).filter((f) => f.atRisk).length, href: '/app/logistique/consommables' },
  ].filter((a) => a.count > 0);

  return {
    fleet: { pieces: live.length, valueCents: fleetValue, byStatus, out: live.filter((a) => a.status === 'site' || a.status === 'transit').length },
    usePct: totalMs ? Math.round((onSiteMs / totalMs) * 100) : null,
    tied: { count: tied.length, valueCents: tied.reduce((n, t) => n + (t.asset.valueCents ?? 0), 0), lost: tiedOf('lost'), repair: tiedOf('repair'), overdue: tiedOf('overdue') },
    costs: { monthly, transport: totalOf('transport'), repair: totalOf('repair'), loss: totalOf('loss'), total: costs.reduce((n, c) => n + c.cents, 0) },
    stores,
    quality: { received: deliveries.length, cleanPct: pct(clean, deliveries.length), late, missing: incidentsOf('missing'), extra: incidentsOf('extra'), damaged: incidentsOf('damaged') },
    watch,
    alerts,
  };
}
