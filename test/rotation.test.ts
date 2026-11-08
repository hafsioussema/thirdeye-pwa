import { describe, expect, it } from 'vitest';
import { corners, fromDegrees, normalizeRotation, rotationDegrees, rotationToward } from '@/lib/layouts/geometry';
import { makeObject } from '@/lib/layouts/schema';

describe('Rotating elements', () => {
  it('shows rotations in degrees within half a turn', () => {
    expect(rotationDegrees(Math.PI / 2)).toBe(90);
    expect(rotationDegrees(-Math.PI / 2)).toBe(-90);
    expect(rotationDegrees(Math.PI)).toBe(180);
    expect(rotationDegrees(-Math.PI)).toBe(180);
    expect(rotationDegrees(Math.PI * 2)).toBe(0);
    expect(rotationDegrees(fromDegrees(270))).toBe(-90);
    expect(rotationDegrees(0.25)).toBe(14.3);
  });
  it('keeps repeated quarter turns inside the schema range', () => {
    let r = 0;
    for (let i = 0; i < 9; i++) r = normalizeRotation(r + Math.PI / 2);
    expect(rotationDegrees(r)).toBe(90);
    expect(Math.abs(r)).toBeLessThanOrEqual(Math.PI);
  });
  it('turns the handle toward the pointer, snapped to 15 degrees', () => {
    const c = { x: 2, z: 3 };
    expect(rotationToward(c, { x: 2, z: 0 })).toBeCloseTo(0);
    expect(rotationDegrees(rotationToward(c, { x: 5, z: 3 })!)).toBe(-90);
    expect(rotationDegrees(rotationToward(c, { x: -1, z: 3 })!)).toBe(90);
    expect(rotationDegrees(rotationToward(c, { x: 2, z: 6 })!)).toBe(180);
    expect(rotationDegrees(rotationToward(c, { x: 3, z: 1.4 })!)).toBe(-30);
    expect(rotationDegrees(rotationToward(c, { x: 3, z: 1.4 }, 0)!)).toBeCloseTo(-32, 0);
    expect(rotationToward(c, c)).toBeNull();
  });
  it('puts the handle where the pointer was, as drawn on the plan', () => {
    const shelf = { ...makeObject('shelf', 's', 'Rayon', 0, 0), width: 4, depth: 2 };
    const pointer = { x: 3, z: 1 };
    const rotation = rotationToward({ x: 0, z: 0 }, pointer, 0)!;
    // Local -z (the handle side) is the midpoint of the first two corners.
    const [a, b] = corners({ ...shelf, rotation });
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    expect(Math.atan2(mid.z, mid.x)).toBeCloseTo(Math.atan2(pointer.z, pointer.x));
  });
});
