import { describe, expect, it } from 'vitest';
import { DEFAULT_BEARING, storeShape } from './store-kit';

const pin = { key: 'k', lat: 36.8018, lng: 10.1834 };
const metres = (a: [number, number], b: [number, number]) => {
  const dx = (a[0] - b[0]) * 111_320 * Math.cos((pin.lat * Math.PI) / 180);
  const dy = (a[1] - b[1]) * 111_320;
  return Math.hypot(dx, dy);
};
const ringOf = (f: GeoJSON.Feature) => (f.geometry as GeoJSON.Polygon).coordinates[0] as [number, number][];

/** A 80 m (east-west) × 40 m (north-south) building centred on the pin, as an OSM-style closed ring. */
const dLng = 40 / (111_320 * Math.cos((pin.lat * Math.PI) / 180));
const dLat = 20 / 111_320;
const outline: [number, number][] = [
  [pin.lng - dLng, pin.lat - dLat], [pin.lng + dLng, pin.lat - dLat], [pin.lng + dLng, pin.lat + dLat], [pin.lng - dLng, pin.lat + dLat], [pin.lng - dLng, pin.lat - dLat],
];

describe('storeShape with the real building outline', () => {
  const shape = storeShape({ ...pin, footprint: outline });

  it('extrudes the exact footprint with a roof, and puts the shop front on it', () => {
    const features = shape.features(true);
    const hall = ringOf(features.find((f) => f.properties?.part === 'hall')!);
    hall.forEach(([lng, lat], i) => {
      expect(lng).toBeCloseTo(outline[i][0], 9);
      expect(lat).toBeCloseTo(outline[i][1], 9);
    });
    expect(features.map((f) => f.properties?.part)).toEqual(['hall', 'cap', 'sign', 'glass', 'canopy']);
    expect(features.every((f) => f.properties?.selected === 1)).toBe(true);
  });

  it('uses the long south wall as facade and looks straight at it', () => {
    expect(shape.focus[1]).toBeCloseTo(pin.lat - dLat, 6); // middle of the south wall
    expect(shape.bearing).toBeCloseTo(0, 6); // camera south of it, looking north
    const [bl, br] = shape.sign;
    expect(br[0]).toBeGreaterThan(bl[0]); // looking north, east is on the right
    expect(metres([bl[0], bl[1]], [br[0], br[1]])).toBeCloseTo(54, 0); // 19 × the lettering height, within the 80 m wall
  });

  it('accepts the outline in either winding order', () => {
    const reversed = storeShape({ ...pin, footprint: [...outline].reverse() });
    expect(reversed.bearing).toBeCloseTo(shape.bearing, 6);
  });
});

describe('storeShape without an outline', () => {
  it('falls back to the generic hypermarket facing the default camera', () => {
    const shape = storeShape({ ...pin, footprint: null });
    const parts = new Set(shape.features(false).map((f) => f.properties?.part));
    expect([...parts].sort()).toEqual(['bay', 'canopy', 'cap', 'glass', 'hall', 'panel', 'parking', 'pole', 'roof', 'sign']);
    expect(shape.bearing).toBe(DEFAULT_BEARING);
    const hall = ringOf(shape.features(false).find((f) => f.properties?.part === 'hall')!);
    expect(metres(hall[0], hall[1])).toBeCloseTo(110, 0);
    expect(metres(hall[1], hall[2])).toBeCloseTo(70, 0);
  });
});
