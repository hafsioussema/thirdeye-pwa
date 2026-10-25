import { describe, expect, it } from 'vitest';
import { findPath, lineFree } from './nav';
import { entranceHere, floorHeight, guessAlignment, placePoints, scanGrid, scanStands, turnOf } from './scan-nav';

const T0 = { up: 'y' as const, yaw: 0, scale: 1, x: 0, y: 0, z: 0 };

/** A scanned room 10 m × 10 m (x from -5 to 5, z from 0 to -10), floor at `floor`, a 4 m shelf across the middle. */
function room(floor = 0, up: 'y' | 'z' = 'y') {
  const pts: number[] = [];
  const push = (x: number, y: number, z: number) => (up === 'y' ? pts.push(x, y, z) : pts.push(x, -z, y)); // z-up file: y_file = -z, z_file = y
  for (let x = -5; x <= 5; x += 0.1) for (let z = 0; z >= -10; z -= 0.1) push(x, floor, z);
  for (let x = -2; x <= 2; x += 0.05) for (let y = 0.1; y <= 1.8; y += 0.1) for (const z of [-5, -5.6]) push(x, floor + y, z);
  return new Float32Array(pts);
}

describe('placePoints', () => {
  it('turns a z-up scan upright, scales, turns about the vertical and moves it', () => {
    const p = placePoints(new Float32Array([1, 0, 0, 0, 0, 2]), { up: 'z', yaw: Math.PI / 2, scale: 2, x: 10, y: 1, z: -3 });
    // (1, 0, 0) stays on x, scaled to 2, turned 90° to -z: x' = 0 + 10, z' = -2 - 3.
    expect([...p.subarray(0, 3)].map((v) => +v.toFixed(5))).toEqual([10, 1, -5]);
    // (0, 0, 2) in a z-up file is 2 m up: y' = 4 + 1.
    expect(+p[4].toFixed(5)).toBe(5);
  });

  it('samples very large scans', () => {
    expect(placePoints(new Float32Array(3000), T0, 100).length).toBeLessThanOrEqual(300 + 3);
  });
});

describe('floorHeight', () => {
  it('finds the floor below the shelves, wherever the scan put it', () => {
    expect(floorHeight(placePoints(room(-1.3), T0))!).toBeCloseTo(-1.3, 1);
    expect(floorHeight(placePoints(room(0.4, 'z'), { ...T0, up: 'z' }))!).toBeCloseTo(0.4, 1);
  });
});

describe('scanGrid', () => {
  const grid = scanGrid(placePoints(room(), T0));

  it('blocks the shelf and lets you walk around it', () => {
    const before = { a: 0, b: 3 }; // in front of the shelf (b = -z)
    const behind = { a: 0, b: 8 };
    expect(lineFree(grid, before, behind)).toBe(false);
    const path = findPath(grid, before, behind)!;
    expect(path.length).toBeGreaterThan(2);
    for (let i = 1; i < path.length; i++) expect(lineFree(grid, path[i - 1], path[i])).toBe(true);
  });

  it('blocks what the scan never saw', () => {
    expect(lineFree(grid, { a: 0, b: 1 }, { a: 12, b: 1 })).toBe(false);
  });
});

describe('scanStands and entranceHere', () => {
  const stand = (key: string) => ({ key, place: key, id: key, spot: null, config: null, members: [], a: 0, b: 0, face: { a: 0, b: -1 } });

  it('puts placed stands where the PM put them and lines up the others ahead of the entrance', () => {
    const [a, b, c] = scanStands([stand('aisle 7'), stand('entrance'), stand('promo')], [{ key: 'entrance', x: 1, z: -2, yaw: Math.PI / 2 }]);
    expect(b).toMatchObject({ a: 1, b: 2, placed: true });
    expect(turnOf(b.face)).toBeCloseTo(Math.PI / 2, 6);
    expect(a.placed).toBe(false);
    expect(c.placed).toBe(false);
    expect(Math.abs(a.a - c.a)).toBeGreaterThanOrEqual(4);
  });

  it('moves the scan so the walker stands at the entrance looking into the store', () => {
    const t = entranceHere(T0, { a: 3, b: 4 }, Math.PI / 2); // at (3, 4), looking to the right (+a)
    const p = placePoints(new Float32Array([3, 0, -4, 4, 0, -4]), t); // the walker's spot, and 1 m to its right
    expect(+p[0].toFixed(5)).toBeCloseTo(0, 5);
    expect(+p[2].toFixed(5)).toBeCloseTo(0, 5);
    // What was to the right is now straight ahead: into the store is -z.
    expect(+p[3].toFixed(5)).toBeCloseTo(0, 5);
    expect(+p[5].toFixed(5)).toBeCloseTo(-1, 5);
  });
});

describe('guessAlignment', () => {
  it('stands a z-up scan upright with its floor at 0', () => {
    const g = guessAlignment(room(0.7, 'z'))!;
    expect(g.up).toBe('z');
    expect(g.y).toBeCloseTo(-0.7, 1);
  });

  it('keeps a y-up scan as it is, floor moved to 0', () => {
    const g = guessAlignment(room(-1.2))!;
    expect(g.up).toBe('y');
    expect(g.y).toBeCloseTo(1.2, 1);
  });
});
