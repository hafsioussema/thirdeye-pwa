import { describe, expect, it } from 'vitest';
import { facade, storeKit } from './store-kit';

const store = { key: 'k', lat: 36.8437, lng: 10.1958 };
const metres = (a: [number, number], b: [number, number]) => {
  const dx = (a[0] - b[0]) * 111_320 * Math.cos((store.lat * Math.PI) / 180);
  const dy = (a[1] - b[1]) * 111_320;
  return Math.hypot(dx, dy);
};

describe('storeKit', () => {
  it('builds every part of the hypermarket around the pin', () => {
    const parts = new Set(storeKit(store, false, 0).map((f) => f.properties?.part));
    expect([...parts].sort()).toEqual(['bay', 'canopy', 'cap', 'glass', 'hall', 'panel', 'parking', 'pole', 'roof', 'sign']);
  });

  it('keeps real sizes when turned to face the camera', () => {
    for (const facing of [0, -28, 90]) {
      const hall = storeKit(store, true, facing).find((f) => f.properties?.part === 'hall')!;
      const ring = (hall.geometry as GeoJSON.Polygon).coordinates[0] as [number, number][];
      expect(metres(ring[0], ring[1])).toBeCloseTo(110, 0); // facade width
      expect(metres(ring[1], ring[2])).toBeCloseTo(70, 0); // depth
      expect(hall.properties?.selected).toBe(1);
    }
  });

  it('centres the store view on the facade, towards the camera', () => {
    const [lng, lat] = facade(store, 0);
    expect(lat).toBeLessThan(store.lat); // facing 0: the facade is on the south side
    expect(metres([lng, lat], [store.lng, store.lat])).toBeCloseTo(22, 0);
  });
});
