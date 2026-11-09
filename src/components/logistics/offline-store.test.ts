import { describe, expect, it } from 'vitest';
import { retryLater } from '@/lib/client/api';
import type { Asset, Place } from '@/lib/logistics/schemas';
import type { Order } from '@/lib/logistics/delivery-schemas';
import { clearSnapshot, enqueue, filterAssets, loadQueue, loadSnapshot, pickInCopy, removeBatch, saveSnapshot, withQueue, type QueuedMove } from './offline-store';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), raw: m };
};
const move = (batchId: string, codes = ['K7QX3M']): QueuedMove => ({ batchId, codes, to: { status: 'lost' }, at: '2026-10-22T10:00:00Z' });

describe('offline queue', () => {
  it('keeps sessions in order and never queues the same batch twice', () => {
    const s = memory();
    enqueue(s, move('a'));
    enqueue(s, move('b'));
    expect(enqueue(s, move('a', ['ZZZZZZ'])).map((m) => m.batchId)).toEqual(['b', 'a']);
    expect(loadQueue(s).find((m) => m.batchId === 'a')).toMatchObject({ codes: ['ZZZZZZ'] });
  });

  it('drops a session once sent', () => {
    const s = memory();
    enqueue(s, move('a'));
    enqueue(s, move('b'));
    expect(removeBatch(s, 'a').map((m) => m.batchId)).toEqual(['b']);
    expect(loadQueue(s)).toHaveLength(1);
  });

  it('survives broken or missing storage', () => {
    const s = memory();
    s.raw.set('logistics.scan.queue', '{not json');
    expect(loadQueue(s)).toEqual([]);
    expect(loadQueue(undefined)).toEqual([]);
    s.raw.set('logistics.scan.queue', JSON.stringify([{ nope: 1 }, move('ok')]));
    expect(loadQueue(s).map((m) => m.batchId)).toEqual(['ok']);
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); }, removeItem: () => {} };
    expect(() => enqueue(full, move('x'))).not.toThrow();
  });

  it('keeps condition reports next to moves, in order', () => {
    const s = memory();
    enqueue(s, move('a'));
    enqueue(s, { kind: 'condition', batchId: 'b', code: 'K7QX3M', condition: 'damaged', at: '2026-10-24T10:00:00Z' });
    expect(loadQueue(s).map((m) => m.kind ?? 'move')).toEqual(['move', 'condition']);
    s.raw.set('logistics.scan.queue', JSON.stringify([{ kind: 'condition', batchId: 'c' }]));
    expect(loadQueue(s)).toEqual([]); // a report without a code is dropped
  });
});

describe('offline copy', () => {
  it('saves, reads and clears the last list', () => {
    const s = memory();
    expect(loadSnapshot(s)).toBeNull();
    saveSnapshot(s, { at: '2026-10-24T10:00:00Z', user: { name: 'Leila' }, assets: [], places: [], history: {}, orders: [], tours: [], repairs: [], supplies: [], supplyMoves: [] });
    expect(loadSnapshot(s)?.at).toBe('2026-10-24T10:00:00Z');
    clearSnapshot(s);
    expect(loadSnapshot(s)).toBeNull();
    s.raw.set('logistics.offline.snapshot', '{"assets":"nope"}');
    expect(loadSnapshot(s)).toBeNull();
    // A copy from an older version of the app (no history, no name) still shows.
    s.raw.set('logistics.offline.snapshot', JSON.stringify({ at: '2026-10-24T10:00:00Z', assets: [], places: [] }));
    expect(loadSnapshot(s)).toMatchObject({ history: {}, user: { name: '' }, orders: [], tours: [] });
  });
});

describe('sending queued changes', () => {
  it('keeps a change for later when offline, signed out or the server fails, drops it on a refusal', () => {
    const r = (status: number, network?: boolean) => ({ ok: false, status, data: null, network });
    expect([r(0, true), r(401), r(403), r(429), r(503)].every(retryLater)).toBe(true);
    expect([r(400), r(404), r(409)].some(retryLater)).toBe(false);
  });
});

describe('the copy as the pages show it', () => {
  const depot: Place = { id: 'd1', kind: 'depot', name: 'Dépôt', address: '', city: '', location: null, archived: false, assets: 2, countPath: null };
  const site: Place = { id: 's1', kind: 'site', name: 'Hypermarché Nord', address: '', city: '', location: null, archived: false, assets: 0, countPath: null };
  const piece = (code: string, over: Partial<Asset> = {}): Asset => ({
    id: code, code, name: `Roll-up ${code}`, category: 'rollup', condition: 'good', status: 'depot', place: { id: 'd1', name: 'Dépôt', kind: 'depot' },
    valueCents: null, note: '', load: null, inRepair: false, retiredAt: null, updatedAt: '2026-10-20T10:00:00Z', ...over,
  });
  const copy = { at: '2026-10-24T09:00:00Z', user: { name: 'Leila' }, places: [depot, site], assets: [piece('AAAAAA'), piece('BBBBBB')], history: { AAAAAA: [] }, orders: [], tours: [], repairs: [], supplies: [], supplyMoves: [] };

  it('applies waiting changes: the piece moves, gets a pending history line, and place counts follow', () => {
    const v = withQueue(copy, [
      { kind: 'move', batchId: 'm', codes: ['AAAAAA'], to: { status: 'site', placeId: 's1' }, at: '2026-10-24T10:00:00Z' },
      { kind: 'condition', batchId: 'c', code: 'AAAAAA', condition: 'damaged', at: '2026-10-24T10:01:00Z' },
      { kind: 'edit', batchId: 'e', code: 'BBBBBB', changes: { name: 'Comptoir', category: 'counter', valueCents: 5000, note: '' }, at: '2026-10-24T10:02:00Z' },
    ]);
    const a = v.assets.find((x) => x.code === 'AAAAAA')!;
    expect(a).toMatchObject({ status: 'site', place: { id: 's1' }, condition: 'damaged' });
    expect(v.history.AAAAAA.map((e) => [e.type, e.pending])).toEqual([['condition', true], ['moved', true]]);
    expect(v.history.AAAAAA[1].from?.place?.id).toBe('d1');
    expect(v.assets.find((x) => x.code === 'BBBBBB')?.name).toBe('Comptoir');
    expect(v.places.map((p) => p.assets)).toEqual([1, 1]);
    expect([...v.pending].sort()).toEqual(['AAAAAA', 'BBBBBB']);
  });

  it('retires a piece and leaves the stored copy untouched', () => {
    const v = withQueue(copy, [{ kind: 'retire', batchId: 'r', code: 'BBBBBB', at: '2026-10-24T10:00:00Z' }]);
    expect(v.assets.find((x) => x.code === 'BBBBBB')?.retiredAt).toBe('2026-10-24T10:00:00Z');
    expect(copy.assets[1].retiredAt).toBeNull();
  });

  it('filters like the server: retired apart, status, category, place, name or exact code, newest first', () => {
    const list = [piece('AAAAAA', { updatedAt: '2026-10-21T00:00:00Z' }), piece('BBBBBB', { status: 'site', place: null }), piece('CCCCCC', { retiredAt: '2026-10-22T00:00:00Z' })];
    expect(filterAssets(list, {}).map((a) => a.code)).toEqual(['AAAAAA', 'BBBBBB']);
    expect(filterAssets(list, { retired: '1' }).map((a) => a.code)).toEqual(['CCCCCC']);
    expect(filterAssets(list, { status: 'site' }).map((a) => a.code)).toEqual(['BBBBBB']);
    expect(filterAssets(list, { placeId: 'd1' }).map((a) => a.code)).toEqual(['AAAAAA']);
    expect(filterAssets(list, { q: 'bbbbbb' }).map((a) => a.code)).toEqual(['BBBBBB']);
    expect(filterAssets(list, { q: 'roll' })).toHaveLength(2);
    // Sorted like the server: by name, by value (highest first, none last).
    const named = [piece('ZZZZZZ', { name: 'Totem' }), piece('YYYYYY', { name: 'Comptoir', valueCents: 5000 }), piece('XXXXXX', { name: 'Borne', valueCents: 90000 })];
    expect(filterAssets(named, { sort: 'name' }).map((a) => a.name)).toEqual(['Borne', 'Comptoir', 'Totem']);
    expect(filterAssets(named, { sort: 'value' }).map((a) => a.name)).toEqual(['Borne', 'Comptoir', 'Totem']);
    expect(filterAssets(named, { sort: 'code' }).map((a) => a.code)).toEqual(['XXXXXX', 'YYYYYY', 'ZZZZZZ']);
  });
});

describe('picking offline', () => {
  const place = (id: string, kind: 'depot' | 'site') => ({ id, name: id, kind, address: '', city: '', location: null });
  const asset = (code: string, over: Partial<Asset> = {}): Asset => ({
    id: code, code, name: code, category: 'rollup', condition: 'good', status: 'depot', place: { id: 'd1', name: 'd1', kind: 'depot' }, valueCents: null, note: '', load: null, inRepair: false, retiredAt: null, updatedAt: '', ...over,
  });
  const order = (id: string, over: Partial<Order> = {}): Order => ({
    id, kind: 'delivery', returnOf: null, campaignId: null, number: id, status: 'confirmed', site: place('s1', 'site'), depot: place('d1', 'depot'), from: '', to: '', note: '', lines: [{ category: 'rollup', quantity: 2, picked: 0 }], supplies: [],
    picked: [], tour: null, receptionPath: null, reception: null, incidents: [], costCents: null, createdAt: '', ...over,
  });
  const assets = new Map([['A1', asset('A1')], ['A2', asset('A2')], ['A3', asset('A3')], ['SITE', asset('SITE', { status: 'site', place: { id: 's1', name: 's1', kind: 'site' } })], ['CPT', asset('CPT', { category: 'counter' })]]);

  it('refuses a piece with an open repair, like the server', () => {
    const o = order('o1');
    const copy = new Map([['BAD', asset('BAD', { inRepair: true })]]);
    expect(pickInCopy(o, { kind: 'pick', batchId: 'b', orderId: 'o1', codes: ['BAD'], at: '' }, [o], copy).refused).toEqual([{ code: 'BAD', reason: 'in_repair' }]);
  });

  it('takes what the server would take: right depot, needed category, free, until the order is ready', () => {
    const o = order('o1');
    const busy = order('o2', { status: 'preparing', picked: [asset('A3')] });
    const first = pickInCopy(o, { kind: 'pick', batchId: 'b', orderId: 'o1', codes: ['A1', 'SITE', 'CPT', 'A3', 'NOPE'], at: '' }, [o, busy], assets);
    const out = first.order;
    expect(out.picked.map((a) => a.code)).toEqual(['A1']);
    expect(first.refused).toEqual([
      { code: 'SITE', reason: 'wrong_place', status: 'site', place: 's1' }, { code: 'CPT', reason: 'not_needed' }, { code: 'A3', reason: 'taken' }, { code: 'NOPE', reason: 'not_found' },
    ]);
    expect(out.status).toBe('preparing');
    const full = pickInCopy(out, { kind: 'pick', batchId: 'c', orderId: 'o1', codes: ['SITE'], here: true, at: '' }, [out, busy], assets).order;
    expect(full).toMatchObject({ status: 'ready', lines: [{ picked: 2 }] });
    expect(full.picked[1]).toMatchObject({ code: 'SITE', status: 'depot', place: { id: 'd1' } });
    expect(pickInCopy(full, { kind: 'pick', batchId: 'd', orderId: 'o1', codes: ['A1'], remove: true, at: '' }, [full], assets).order.status).toBe('preparing');
  });

  it('is not ready while its consumables are not all set aside (lot 5)', () => {
    const supply = (prepared: number) => [{ id: 'F', name: 'Flyer', kind: 'flyer' as const, ean: null, quantity: 100, prepared, received: null }];
    const pick = (o: Order) => pickInCopy(o, { kind: 'pick', batchId: 'b', orderId: 'o1', codes: ['A1', 'A2'], at: '' }, [o], assets).order.status;
    expect(pick(order('o1', { supplies: supply(40) }))).toBe('preparing');
    expect(pick(order('o1', { supplies: supply(100) }))).toBe('ready');
  });
});
