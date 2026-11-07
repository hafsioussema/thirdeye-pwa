import { describe, expect, it } from 'vitest';
import type { Order, Tour } from './delivery-schemas';
import type { Asset, Repair } from './schemas';
import { logisticsStats, periodFrom, type StatsEvent, type StatsInput } from './stats';

const today = '2026-10-31';
const place = (id: string, kind: 'depot' | 'site') => ({ id, name: id, kind, address: '', city: '', location: null });
const piece = (code: string, over: Partial<Asset> = {}): Asset => ({
  id: code, code, name: code, category: 'rollup', condition: 'good', status: 'depot', place: { id: 'd1', name: 'd1', kind: 'depot' }, valueCents: 10000, note: '', load: null, inRepair: false, retiredAt: null, updatedAt: '2026-10-01T00:00:00.000Z', ...over,
});
const order = (id: string, over: Partial<Order> = {}): Order => ({
  id, kind: 'delivery', returnOf: null, campaignId: null, number: id, status: 'delivered', site: place('Lac', 'site'), depot: place('d1', 'depot'), from: '2026-10-10', to: '2026-10-20', note: '', lines: [], supplies: [],
  picked: [], tour: null, receptionPath: null, reception: null, incidents: [], costCents: null, createdAt: '', ...over,
});
const reception = (at: string): Order['reception'] => ({ at, by: '', checked: [], missing: [], extra: [], damaged: [], photoIds: [], gps: null, note: '' });
const tour = (date: string, costCents: number | null): Tour => ({ id: date, kind: 'delivery', date, status: 'done', depot: place('d1', 'depot'), vehicle: '', cargo: null, driverName: '', driverPhone: '', stops: [], unpinned: [], distanceKm: 0, position: null, costCents });
const repair = (over: Partial<Repair> = {}): Repair => ({ id: 'r', code: 'A', name: 'A', category: 'rollup', status: 'todo', problem: 'x', photoId: null, repairer: '', costCents: null, note: '', orderId: null, openedAt: '2026-10-20T10:00:00.000Z', closedAt: null, ...over });
const move = (at: string, from: Asset['status'] | null, to: Asset['status'], type = 'moved'): StatsEvent => ({ at, type, from: from ? { status: from } : null, to: { status: to } });
const input = (over: Partial<StatsInput> = {}): StatsInput => ({ assets: [], orders: [], tours: [], repairs: [], history: {}, ...over });

describe('logistics stats', () => {
  it('turns a period into its first day', () => {
    expect(periodFrom('30', today)).toBe('2026-10-02');
    expect(periodFrom('all', today)).toBeNull();
  });

  it('measures use: time on site over the time the piece existed in the period', () => {
    const history = { A: [move('2026-10-21T00:00:00.000Z', 'depot', 'site'), move('2026-10-11T00:00:00.000Z', null, 'depot', 'created')] };
    expect(logisticsStats(input({ assets: [piece('A', { status: 'site' })], history }), null, '2026-10-30').usePct).toBe(50);

    // On site since before the period, and still there: the whole period.
    const before = { B: [move('2026-09-01T00:00:00.000Z', 'depot', 'site'), move('2026-08-01T00:00:00.000Z', null, 'depot', 'created')] };
    expect(logisticsStats(input({ assets: [piece('B', { status: 'site' })], history: before }), '2026-10-02', today).usePct).toBe(100);

    // Back at the depot before the period: nothing. No history at all: where it is now.
    const gone = { C: [move('2026-09-20T00:00:00.000Z', 'site', 'depot'), move('2026-09-01T00:00:00.000Z', 'depot', 'site')] };
    expect(logisticsStats(input({ assets: [piece('C')], history: gone }), '2026-10-02', today).usePct).toBe(0);
    expect(logisticsStats(input({ assets: [piece('D', { status: 'site' })] }), '2026-10-02', today).usePct).toBe(100);
    expect(logisticsStats(input(), '2026-10-02', today).usePct).toBeNull();
  });

  it('adds up costs by month and kind, within the period only; a piece found again is no loss', () => {
    const lost = piece('L', { status: 'lost', valueCents: 50000, place: null });
    const found = piece('F', { status: 'depot', valueCents: 70000 });
    const history = { L: [move('2026-10-05T09:00:00.000Z', 'site', 'lost')], F: [move('2026-10-06T09:00:00.000Z', 'lost', 'depot'), move('2026-10-05T09:00:00.000Z', 'site', 'lost')] };
    const stats = logisticsStats(input({
      assets: [lost, found], history, tours: [tour('2026-09-15', 2000), tour('2026-10-15', 3000), tour('2026-01-15', 9999)], repairs: [repair({ costCents: 8000 })],
    }), '2026-09-01', today);
    expect(stats.costs).toMatchObject({ transport: 5000, repair: 8000, loss: 50000, total: 63000 });
    expect(stats.costs.monthly).toEqual([{ month: '2026-09', transport: 2000, repair: 0, loss: 0 }, { month: '2026-10', transport: 3000, repair: 8000, loss: 50000 }]);
  });

  it('fills the months without a cost, and shows none with no data', () => {
    const stats = logisticsStats(input({ tours: [tour('2026-07-15', 100), tour('2026-10-15', 100)] }), null, today);
    expect(stats.costs.monthly.map((m) => m.month)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10']);
    expect(logisticsStats(input(), null, today).costs.monthly).toEqual([]);
  });

  it('counts each tied-up piece once, with its value', () => {
    const stats = logisticsStats(input({
      assets: [piece('M', { status: 'maintenance', inRepair: true }), piece('R', { inRepair: true }), piece('L', { status: 'lost' }), piece('OK')],
    }), null, today);
    expect(stats.tied).toMatchObject({ count: 3, valueCents: 30000, repair: { count: 2 }, lost: { count: 1 } });
  });

  it('ranks stores by their transport and repairs', () => {
    const stats = logisticsStats(input({
      orders: [order('o1', { costCents: 1000 }), order('o2', { site: place('Marsa', 'site'), costCents: 5000 })],
      repairs: [repair({ costCents: 7000, orderId: 'o1' })],
    }), null, today);
    expect(stats.stores).toEqual([{ name: 'Lac', cents: 8000 }, { name: 'Marsa', cents: 5000 }]);
  });

  it('measures quality on deliveries received in the period, and survives none', () => {
    const late = order('o1', { reception: reception('2026-10-12T08:00:00.000Z') });
    const issues = order('o2', { status: 'delivered_issues', from: '2026-10-15', reception: reception('2026-10-15T08:00:00.000Z'), incidents: [{ type: 'damaged', code: 'A', name: '', note: '', photoId: null, at: '', supplyId: null, quantity: null }] });
    const old = order('o3', { reception: reception('2026-01-01T08:00:00.000Z') });
    expect(logisticsStats(input({ orders: [late, issues, old] }), '2026-10-02', today).quality).toMatchObject({ received: 2, cleanPct: 50, late: 1, damaged: 1, missing: 0 });
    expect(logisticsStats(input(), null, today).quality).toMatchObject({ received: 0, cleanPct: null, late: 0 });
  });

  it('lists the pieces repaired the most', () => {
    const repairs = [repair({ id: '1', code: 'A' }), repair({ id: '2', code: 'A', costCents: 500 }), repair({ id: '3', code: 'B', costCents: 9000 })];
    expect(logisticsStats(input({ repairs }), null, today).watch.map((w) => [w.code, w.files, w.cents])).toEqual([['A', 2, 500], ['B', 1, 9000]]);
  });

  it('raises an alert only when something needs doing, each with where to do it', () => {
    const site = { id: 'Lac', name: 'Lac', kind: 'site' as const };
    const keys = (over: Partial<StatsInput>) => logisticsStats(input(over), null, today).alerts.map((a) => a.key);
    expect(keys({})).toEqual([]);
    // Period over with pieces still there; still running is no alert.
    expect(keys({ orders: [order('o1', { to: '2026-10-20', picked: [piece('A', { status: 'site', place: site })] })] })).toEqual(['toCollect']);
    expect(keys({ orders: [order('o1', { to: '2026-11-20', picked: [piece('A', { status: 'site', place: site })] })] })).toEqual([]);
    // A return on its way to the depot.
    expect(keys({ orders: [order('r1', { kind: 'return', status: 'in_transit' })] })).toEqual(['toCheck']);
    // Ready and due by tomorrow with no run; later is no alert yet.
    expect(keys({ orders: [order('o1', { status: 'ready', from: '2026-11-01' })] })).toEqual(['unplanned']);
    expect(keys({ orders: [order('o1', { status: 'ready', from: '2026-11-02' })] })).toEqual([]);
    // A repair open for more than 14 days; a closed one never.
    expect(keys({ repairs: [repair({ openedAt: '2026-10-10T10:00:00.000Z' })] })).toEqual(['oldRepairs']);
    expect(keys({ repairs: [repair({ openedAt: '2026-10-20T10:00:00.000Z' })] })).toEqual([]);
    expect(keys({ repairs: [repair({ openedAt: '2026-10-10T10:00:00.000Z', status: 'done' })] })).toEqual([]);
    // A missing piece nobody closed; once lost or found, nothing.
    const missing = (status: Asset['status']) => order('o1', { to: '2026-11-20', picked: [piece('A', { status, place: null })], incidents: [{ type: 'missing', code: 'A', name: '', note: '', photoId: null, at: '', supplyId: null, quantity: null }] });
    const alert = logisticsStats(input({ orders: [missing('transit')] }), null, today).alerts[0];
    expect(alert).toMatchObject({ key: 'missing', count: 1, href: '/app/logistique/commandes/o1' });
    expect(keys({ orders: [missing('lost')] })).toEqual([]);
    expect(keys({ orders: [missing('depot')] })).toEqual([]);
    // A consumable under its minimum on a site; none without consumables (a copy saved before lot 5).
    const flyer = (quantity: number) => ({ id: 'F', name: 'Flyer', kind: 'flyer' as const, ean: null, unitCostCents: null, minStock: 50, retiredAt: null, stock: [{ place: site, quantity }] });
    expect(logisticsStats(input({ supplies: [flyer(10)], supplyMoves: [] }), null, today).alerts).toEqual([{ key: 'stockout', count: 1, href: '/app/logistique/consommables' }]);
    expect(keys({ supplies: [flyer(80)], supplyMoves: [] })).toEqual([]);
  });

  it('reads a copy saved before repairs existed', () => {
    const old = { ...input({ assets: [piece('A')] }), repairs: undefined } as unknown as StatsInput;
    expect(logisticsStats(old, null, today).fleet.pieces).toBe(1);
  });
});
