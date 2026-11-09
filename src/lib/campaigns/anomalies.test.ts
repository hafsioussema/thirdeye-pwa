import { describe, expect, it } from 'vitest';
import { expenseWarnings, median } from './anomalies';

const existing = [
  { id: 'a', label: 'Impression flyers', amount: 120.5, spentOn: '2026-11-02', reference: 'FA-2026/01' },
  { id: 'b', label: 'Transport', amount: 80, spentOn: '2026-11-04', reference: null },
];

describe('median', () => {
  it('takes the middle value, or the mean of the two middle ones', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBe(0);
  });
});

describe('expenseWarnings', () => {
  it('flags the same invoice number, whatever its case or separators', () => {
    const w = expenseWarnings({ amount: 999, spentOn: '2026-11-06', reference: 'fa 2026 01' }, existing, []);
    expect(w).toEqual([{ kind: 'duplicate', reason: 'reference', match: { id: 'a', label: 'Impression flyers', amount: 120.5, spentOn: '2026-11-02' } }]);
  });

  it('flags the same amount within a day, not two days apart', () => {
    expect(expenseWarnings({ amount: 80, spentOn: '2026-11-05' }, existing, [])[0]).toMatchObject({ kind: 'duplicate', reason: 'amountDate', match: { id: 'b' } });
    expect(expenseWarnings({ amount: 80, spentOn: '2026-11-06' }, existing, [])).toEqual([]);
  });

  it('flags an amount over 3 times the usual one, once there is enough history', () => {
    expect(expenseWarnings({ amount: 400, spentOn: '2026-11-06' }, [], [100, 90, 110])).toEqual([{ kind: 'unusual', usual: 100, ratio: 4 }]);
    expect(expenseWarnings({ amount: 300, spentOn: '2026-11-06' }, [], [100, 90, 110])).toEqual([]); // exactly 3x: fine
    expect(expenseWarnings({ amount: 400, spentOn: '2026-11-06' }, [], [100, 90])).toEqual([]); // too little history
  });

  it('can warn of both at once', () => {
    const w = expenseWarnings({ amount: 80, spentOn: '2026-11-04' }, existing, [10, 12, 15]);
    expect(w.map((x) => x.kind)).toEqual(['duplicate', 'unusual']);
  });
});
