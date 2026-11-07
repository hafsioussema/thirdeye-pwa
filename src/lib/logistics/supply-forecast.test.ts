import { describe, expect, it } from 'vitest';
import type { Order } from './delivery-schemas';
import { forecast, forecastAll, runningUntil } from './supply-forecast';
import type { Supply, SupplyMove } from './supply-schemas';

const move = (type: SupplyMove['type'], at: string, delta: number, counted: number | null = null, placeId = 'S1'): SupplyMove => ({
  supplyId: 'P1', placeId, type, delta, counted, orderId: null, by: '', at: `${at}T09:00:00.000Z`,
});
const base = { supplyId: 'P1', placeId: 'S1', minStock: null, today: '2026-11-10' };

describe('forecast', () => {
  // 500 flyers arrive on the 1st, 400 are left on the 3rd, 300 on the 5th: 50 a day.
  const moves = [move('received', '2026-11-01', 500), move('count', '2026-11-03', -100, 400), move('count', '2026-11-05', -100, 300)];

  it('makes a rate from the counts, then estimates today and the day it runs out', () => {
    const f = forecast(moves, { ...base, stock: 300, today: '2026-11-07' });
    expect(f).toMatchObject({ perDay: 50, stock: 219, daysLeft: 4, outOn: '2026-11-11', lastCountAt: '2026-11-05T09:00:00.000Z' });
    expect(f.atRisk).toBe(true); // out within a week
    expect(f.suggest).toBe(131); // a week at 50 a day, less what is there
  });

  it('keeps what arrived between two counts out of what was used', () => {
    const withDelivery = [...moves, move('received', '2026-11-06', 200), move('count', '2026-11-07', -100, 400)];
    expect(forecast(withDelivery, { ...base, stock: 400, today: '2026-11-07' }).perDay).toBe(50);
  });

  it('covers the order running on site, not just a week', () => {
    const f = forecast(moves, { ...base, stock: 300, today: '2026-11-05', until: '2026-11-08' });
    expect(f).toMatchObject({ daysLeft: 6, atRisk: false, suggest: 0 }); // lasts past the 8th
    expect(forecast(moves, { ...base, stock: 300, today: '2026-11-05', until: '2026-11-20' })).toMatchObject({ atRisk: true, suggest: 500 });
  });

  it('makes up no rate below two counts, but still alerts under the minimum', () => {
    const one = [move('received', '2026-11-01', 50), move('count', '2026-11-03', -10, 40)];
    expect(forecast(one, { ...base, stock: 40 })).toMatchObject({ perDay: null, daysLeft: null, outOn: null, atRisk: false, stock: 40 });
    expect(forecast(one, { ...base, stock: 40, minStock: 50 })).toMatchObject({ atRisk: true, suggest: 10 });
  });

  it('ignores counts older than 60 days and other places', () => {
    const old = [move('count', '2026-08-01', -100, 400), move('count', '2026-08-03', -100, 300), move('count', '2026-11-03', -50, 50, 'S2')];
    expect(forecast(old, { ...base, stock: 300 }).perDay).toBeNull();
  });
});

describe('forecastAll', () => {
  const place = (id: string, kind: 'site' | 'depot') => ({ id, name: id, kind });
  const supply = (id: string, stock: Supply['stock'], retiredAt: string | null = null): Supply => ({ id, name: id, kind: 'flyer', ean: null, unitCostCents: null, minStock: 10, retiredAt, stock });
  const order = { kind: 'delivery', status: 'delivered', site: { id: 'S1' }, from: '2026-11-01', to: '2026-11-30' } as unknown as Order;

  it('looks at sites only, skips retired products, puts the ones at risk first', () => {
    const all = forecastAll(
      [supply('A', [{ place: place('D1', 'depot'), quantity: 5 }, { place: place('S1', 'site'), quantity: 100 }]), supply('B', [{ place: place('S1', 'site'), quantity: 3 }]), supply('C', [{ place: place('S1', 'site'), quantity: 1 }], '2026-11-01')],
      [], [order], '2026-11-10',
    );
    expect(all.map((f) => [f.supply.id, f.place.id, f.atRisk])).toEqual([['B', 'S1', true], ['A', 'S1', false]]);
  });

  it('knows until when a running delivery lasts', () => {
    expect(runningUntil([order], 'S1', '2026-11-10')).toBe('2026-11-30');
    expect(runningUntil([order], 'S1', '2026-12-01')).toBeNull();
    expect(runningUntil([{ ...order, status: 'cancelled' }], 'S1', '2026-11-10')).toBeNull();
  });
});
