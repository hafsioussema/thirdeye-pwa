import { describe, expect, it } from 'vitest';
import { maxInWindow, redemptionFlags, responseFlags } from './anomalies';

const at = (s: number) => new Date(1_700_000_000_000 + s * 1000);
const resp = (s: number, rating = 5) => ({ submittedAt: at(s), answers: [{ questionId: 'overall', n: rating }] });

describe('review flags', () => {
  it('finds the busiest window', () => expect(maxInWindow([0, 10_000, 20_000, 200_000].map((x) => x + 1), 60)).toBe(3));
  it('flags a burst of rapid submissions but not a steady flow', () => {
    const burst = Array.from({ length: 9 }, (_, i) => resp(i * 3, 1 + (i % 5)));
    expect(responseFlags('s', burst).map((f) => f.kind)).toEqual(['rapid_submissions']);
    const steady = Array.from({ length: 9 }, (_, i) => resp(i * 120, 1 + (i % 5)));
    expect(responseFlags('s', steady)).toEqual([]);
  });
  it('flags many identical answer patterns only with enough responses', () => {
    const same = Array.from({ length: 12 }, (_, i) => resp(i * 300, 5));
    expect(responseFlags('s', same).map((f) => f.kind)).toEqual(['repeated_answers']);
    expect(responseFlags('s', same.slice(0, 6))).toEqual([]);
  });
  it('flags redemption bursts by one person', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ redeemedAt: at(i * 10), redeemedBy: 'u1' }));
    expect(redemptionFlags('s', many)[0]).toMatchObject({ kind: 'redemption_burst', count: 10 });
    expect(redemptionFlags('s', many.map((r, i) => ({ ...r, redeemedBy: `u${i}` })))).toEqual([]);
  });
});
