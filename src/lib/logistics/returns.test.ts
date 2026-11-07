import { describe, expect, it } from 'vitest';
import type { Order } from './delivery-schemas';
import { returnable } from './returns';
import type { Asset } from './schemas';

const place = (id: string, kind: 'depot' | 'site') => ({ id, name: id, kind, address: '', city: '', location: null });
const piece = (code: string, over: Partial<Asset> = {}): Asset => ({
  id: code, code, name: code, category: 'rollup', condition: 'good', status: 'site', place: { id: 's1', name: 's1', kind: 'site' }, valueCents: null, note: '', load: null, inRepair: false, retiredAt: null, updatedAt: '', ...over,
});
const order = (id: string, over: Partial<Order> = {}): Order => ({
  id, kind: 'delivery', returnOf: null, campaignId: null, number: id, status: 'delivered', site: place('s1', 'site'), depot: place('d1', 'depot'), from: '2026-10-01', to: '2026-10-20', note: '', lines: [], supplies: [],
  picked: [], tour: null, receptionPath: null, reception: null, incidents: [], costCents: null, createdAt: '', ...over,
});

describe('returnable', () => {
  it('lists delivered orders with pieces still on their site, ended periods first', () => {
    const running = order('o1', { to: '2026-11-30', picked: [piece('A')] });
    const ended = order('o2', { to: '2026-10-20', picked: [piece('B')] });
    const out = returnable([running, ended], '2026-10-25');
    expect(out.map((r) => [r.order.id, r.ended])).toEqual([['o2', true], ['o1', false]]);
  });

  it('leaves out pieces that moved, were retired, or are already on a return', () => {
    const o = order('o1', {
      picked: [piece('STAY'), piece('GONE', { status: 'depot', place: { id: 'd1', name: 'd1', kind: 'depot' } }), piece('OTHER', { place: { id: 's2', name: 's2', kind: 'site' } }), piece('OLD', { retiredAt: '2026-10-02' }), piece('BACK')],
    });
    const back = order('r1', { kind: 'return', status: 'ready', picked: [piece('BACK')] });
    expect(returnable([o, back], '2026-10-25')[0].pieces.map((a) => a.code)).toEqual(['STAY']);
  });

  it('skips orders with nothing to collect, not delivered yet, and returns themselves', () => {
    const closed = order('r2', { kind: 'return', status: 'delivered', picked: [piece('A')] });
    const road = order('o3', { status: 'in_transit', picked: [piece('B')] });
    const empty = order('o4', { picked: [] });
    expect(returnable([closed, road, empty], '2026-10-25')).toEqual([]);
  });

  it('a finished return frees its pieces for a later one', () => {
    const o = order('o1', { picked: [piece('A')] });
    const done = order('r1', { kind: 'return', status: 'cancelled', picked: [piece('A')] });
    expect(returnable([o, done], '2026-10-25')[0].pieces).toHaveLength(1);
  });
});
