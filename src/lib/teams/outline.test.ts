import { describe, expect, it } from 'vitest';
import { centreOf, grow, inside, metresPerDegree, outlineFrom } from './outline';

const square = (lng: number, lat: number, d: number): [number, number][] => [[lng, lat], [lng + d, lat], [lng + d, lat + d], [lng, lat + d], [lng, lat]];

describe('outlineFrom', () => {
  it('keeps the outer ring of a polygon, closed and rounded', () => {
    const ring = outlineFrom({ type: 'Polygon', coordinates: [[[10.1, 36.8], [10.1001234567, 36.8], [10.1001234567, 36.8001], [10.1, 36.8001]], square(0, 0, 1)] });
    expect(ring).toEqual([[10.1, 36.8], [10.100123, 36.8], [10.100123, 36.8001], [10.1, 36.8001], [10.1, 36.8]]);
  });

  it('picks the largest part of a multipolygon and refuses other shapes', () => {
    const big = square(10.1, 36.8, 0.001);
    const rounded = big.map(([lng, lat]) => [Math.round(lng * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6]);
    expect(outlineFrom({ type: 'MultiPolygon', coordinates: [[square(10.2, 36.8, 0.0001)], [big]] })).toEqual(rounded);
    expect(outlineFrom({ type: 'Point', coordinates: [10.1, 36.8] })).toBeNull();
  });

  it('thins very detailed outlines to the API limit', () => {
    const many = Array.from({ length: 500 }, (_, i) => [10.1 + Math.cos(i / 80) * 0.001, 36.8 + Math.sin(i / 80) * 0.001] as [number, number]);
    const ring = outlineFrom({ type: 'Polygon', coordinates: [many] })!;
    expect(ring.length).toBeLessThanOrEqual(200);
    expect(ring[0]).toEqual(ring.at(-1));
  });
});

describe('centreOf', () => {
  it('is the middle of the building', () => {
    expect(centreOf(square(10.1, 36.8, 0.002))).toEqual({ lng: 10.101, lat: 36.801 });
  });
});

describe('grow', () => {
  it('pushes every side of the building out by the same distance', () => {
    const d = 0.001;
    const k = metresPerDegree(36.8);
    for (const ring of [square(10.1, 36.8, d), [...square(10.1, 36.8, d)].reverse()]) {
      const grown = grow(ring, 2);
      expect(grown).toHaveLength(5);
      expect(grown[0]).toEqual(grown.at(-1));
      const xs = grown.map(([lng]) => lng);
      const ys = grown.map(([, lat]) => lat);
      expect((Math.min(...xs) - 10.1) * k.x).toBeCloseTo(-2, 5);
      expect((Math.max(...xs) - 10.1 - d) * k.x).toBeCloseTo(2, 5);
      expect((Math.min(...ys) - 36.8) * k.y).toBeCloseTo(-2, 5);
      expect((Math.max(...ys) - 36.8 - d) * k.y).toBeCloseTo(2, 5);
    }
  });
});

describe('inside', () => {
  it('tells points in the building from points outside', () => {
    const ring = square(10.1, 36.8, 0.002);
    expect(inside(ring, [10.101, 36.801])).toBe(true);
    expect(inside(ring, [10.103, 36.801])).toBe(false);
    expect(inside(ring, [10.101, 36.799])).toBe(false);
  });
});
