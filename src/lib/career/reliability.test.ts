import { describe, expect, it } from 'vitest';
import { computeReliability } from './reliability';

describe('computeReliability', () => {
  it('uses ratings only while field signals are unavailable', () => {
    expect(computeReliability({ ratingAvg: 4, ratingCount: 2 })).toEqual({ score: 80, basis: 'ratings_only' });
  });

  it('returns the lower boundary for no ratings and the upper boundary for perfect signals', () => {
    expect(computeReliability({ ratingAvg: 0, ratingCount: 0 })).toEqual({ score: 0, basis: 'ratings_only' });
    expect(
      computeReliability({ attended: 10, scheduled: 10, onTime: 10, incidents: 0, ratingAvg: 5, ratingCount: 10 }),
    ).toEqual({ score: 100, basis: 'full' });
  });

  it('clamps ratings and incident penalties to the 0 to 100 range', () => {
    expect(computeReliability({ ratingAvg: 10, ratingCount: 1 }).score).toBe(100);
    expect(computeReliability({ attended: 0, scheduled: 10, onTime: 0, incidents: 10, ratingAvg: 0, ratingCount: 1 }).score).toBe(0);
  });
});
