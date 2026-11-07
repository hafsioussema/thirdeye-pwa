import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { computeRoi, headlineFor, sampleFieldResults } from './roi';
import { unitValueBody } from './schemas';

const results = { units: 400, contacts: 2000, samples: 1000, days: 20, reportedUntil: '2026-11-06' };
const day = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe('campaign ROI', () => {
  it('compares what the units sold bring with what was spent', () => {
    const r = computeRoi({ spent: 5000, results, unitValue: 15, objective: 'ventes' });
    expect(r.returns).toBe(6000);
    expect(r.roiPercent).toBe(20);
    expect(r.headline).toBe('roi');
  });

  it('is negative while sales do not cover the spending', () => {
    expect(computeRoi({ spent: 8000, results, unitValue: 15 }).roiPercent).toBe(-25);
  });

  it('gives the cost of each result, to the millime', () => {
    const r = computeRoi({ spent: 1000, results: { ...results, units: 3 }, unitValue: null });
    expect(r.costPerSale).toBe(333.333);
    expect(r.costPerContact).toBe(0.5);
    expect(r.costPerSample).toBe(1);
  });

  it('has no ROI without a unit value, and no cost per result when there is none', () => {
    const r = computeRoi({ spent: 1000, results: { ...results, units: 0 }, unitValue: null });
    expect(r.returns).toBeNull();
    expect(r.roiPercent).toBeNull();
    expect(r.costPerSale).toBeNull();
  });

  it('has nothing to show before the first report', () => {
    const r = computeRoi({ spent: 1000, results: null, unitValue: 10 });
    expect(r.returns).toBeNull();
    expect(r.costPerContact).toBeNull();
  });
});

describe('the figure put first', () => {
  it('follows the objective: the return for sales, the cost per contact for reach', () => {
    expect(headlineFor('ventes', true)).toBe('roi');
    expect(headlineFor('ventes', false)).toBe('costPerSale');
    expect(headlineFor('fidelisation', true)).toBe('roi');
    expect(headlineFor('notoriete', true)).toBe('costPerContact');
    expect(headlineFor('contacts', false)).toBe('costPerContact');
    expect(headlineFor(null, false)).toBe('costPerSale');
  });
});

describe('sample field results', () => {
  const c = { _id: new Types.ObjectId(), startsAt: day('2026-11-01'), endsAt: day('2026-11-30'), needs: { promoters: { count: 2 } } };

  it('count the days already over, per promoter', () => {
    const r = sampleFieldResults(c, day('2026-11-06'))!;
    expect(r.days).toBe(10); // 5 days (1st to 5th) × 2 promoters
    expect(r.reportedUntil).toBe('2026-11-05');
    expect(r.units).toBeGreaterThan(0);
  });

  it('stop at the last day, and are none before the first day is over', () => {
    expect(sampleFieldResults(c, day('2026-12-15'))!.reportedUntil).toBe('2026-11-30');
    expect(sampleFieldResults(c, day('2026-11-01'))).toBeNull();
  });

  it('are the same for the same campaign (no random figures between two visits)', () => {
    expect(sampleFieldResults(c, day('2026-11-06'))).toEqual(sampleFieldResults(c, day('2026-11-06')));
  });
});

describe('unit value', () => {
  it('is a positive amount in millimes, or null to clear it', () => {
    expect(unitValueBody.safeParse({ unitValue: 12.5 }).success).toBe(true);
    expect(unitValueBody.safeParse({ unitValue: null }).success).toBe(true);
    expect(unitValueBody.safeParse({ unitValue: 0 }).success).toBe(false);
    expect(unitValueBody.safeParse({ unitValue: 1.2345 }).success).toBe(false);
  });
});
