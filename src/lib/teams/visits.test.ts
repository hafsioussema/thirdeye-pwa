import { describe, expect, it } from 'vitest';
import { distanceKm } from './map';
import { MAX_ROUTE_STOPS, planVisits, routeLink } from './visits';

// Four stores on a line, east to west, listed out of order.
const at = (key: string, lng: number) => ({ key, lat: 36.8, lng });
const stops = [at('c', 10.3), at('a', 10.1), at('d', 10.4), at('b', 10.2)];

describe('planVisits', () => {
  it('visits every store once along the shortest path', () => {
    const plan = planVisits(stops);
    expect(plan.stops.map((s) => s.key).join('')).toMatch(/^(abcd|dcba)$/);
    expect(plan.km).toBeCloseTo(distanceKm(at('a', 10.1), at('d', 10.4)), 2);
    expect(plan.legs[0]).toBe(0);
  });

  it('starts from the PM when their position is known', () => {
    const plan = planVisits(stops, { lat: 36.8, lng: 10.45 });
    expect(plan.stops.map((s) => s.key).join('')).toBe('dcba');
    expect(plan.legs[0]).toBeCloseTo(distanceKm({ lat: 36.8, lng: 10.45 }, at('d', 10.4)), 5);
  });

  it('handles no store and a single store', () => {
    expect(planVisits([])).toEqual({ stops: [], legs: [], km: 0 });
    expect(planVisits([at('a', 10.1)]).stops.map((s) => s.key)).toEqual(['a']);
  });
});

describe('routeLink', () => {
  it('goes through the stops in order, from the current position', () => {
    const url = new URL(routeLink([at('a', 10.1), at('b', 10.2), at('c', 10.3)]));
    expect(url.searchParams.get('destination')).toBe('36.8,10.3');
    expect(url.searchParams.get('waypoints')).toBe('36.8,10.1|36.8,10.2');
    expect(url.searchParams.has('origin')).toBe(false);
  });

  it('keeps the first stops that fit in a link', () => {
    const many = Array.from({ length: 14 }, (_, i) => at(String(i), 10 + i / 100));
    const url = new URL(routeLink(many));
    expect(url.searchParams.get('waypoints')!.split('|')).toHaveLength(MAX_ROUTE_STOPS - 1);
  });
});
