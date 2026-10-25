import { describe, expect, it } from 'vitest';
import { roadRoute, straightRoad } from './road';
import { bearing } from './route-plan';

describe('roads', () => {
  it('falls back to a straight line, with its length and city-speed time, when there is no router', async () => {
    process.env.OSRM_URL = '';
    const road = await roadRoute([{ lat: 36.75, lng: 10.23 }, { lat: 36.85, lng: 10.23 }]);
    expect(road).toMatchObject({ byRoad: false, steps: [], coordinates: [[10.23, 36.75], [10.23, 36.85]] });
    expect(road.distanceM).toBeGreaterThan(11_000);
    expect(road.durationS).toBe(Math.round(road.distanceM / (35 / 3.6)));
    expect(straightRoad([{ lat: 1, lng: 1 }])).toMatchObject({ distanceM: 0, coordinates: [[1, 1]] });
  });

  it('gives the heading from one point to the next (0 = north, 90 = east)', () => {
    expect(Math.round(bearing({ lat: 36.8, lng: 10.2 }, { lat: 36.9, lng: 10.2 }))).toBe(0);
    expect(Math.round(bearing({ lat: 36.8, lng: 10.2 }, { lat: 36.8, lng: 10.3 }))).toBe(90);
    expect(Math.round(bearing({ lat: 36.8, lng: 10.2 }, { lat: 36.7, lng: 10.2 }))).toBe(180);
    expect(Math.round(bearing({ lat: 36.8, lng: 10.2 }, { lat: 36.8, lng: 10.1 }))).toBe(270);
  });
});
