import { describe, expect, it } from 'vitest';
import { freeSpot, insideWithRoom, problemAt, type Room } from './placement';

/** A 20 m × 30 m store, door in the middle of the front wall (b = 0), one stand at (5, 15). */
const outline = [{ a: -10, b: 0 }, { a: 10, b: 0 }, { a: 10, b: 30 }, { a: -10, b: 30 }];
const room: Room = { fits: insideWithRoom(outline, 2), others: [{ a: 5, b: 15, name: 'Aisle 7' }], gap: 3.6, entrance: { half: 1.8, depth: 4 }, reach: 30, step: 0.5 };

describe('placement rules', () => {
  it('says what is wrong with a spot', () => {
    expect(problemAt(room, { a: 0, b: 12 })).toBeNull();
    expect(problemAt(room, { a: 9.5, b: 12 })).toEqual({ reason: 'outside', near: null }); // against the wall
    expect(problemAt(room, { a: 0, b: 40 })).toEqual({ reason: 'outside', near: null });
    expect(problemAt(room, { a: 0.5, b: 2.5 })).toEqual({ reason: 'entrance', near: null });
    expect(problemAt(room, { a: 6, b: 16 })).toEqual({ reason: 'stand', near: 'Aisle 7' });
  });

  it('keeps a good spot and moves a bad one to the nearest good one', () => {
    expect(freeSpot(room, { a: 0, b: 12 })).toEqual({ at: { a: 0, b: 12 }, problem: null });
    for (const wanted of [{ a: 6, b: 16 }, { a: 0.5, b: 2.5 }, { a: 9.8, b: 20 }, { a: 0, b: 33 }]) {
      const got = freeSpot(room, wanted)!;
      expect(got.problem).not.toBeNull();
      expect(problemAt(room, got.at)).toBeNull();
      expect(Math.hypot(got.at.a - wanted.a, got.at.b - wanted.b)).toBeLessThan(6); // near where it was wanted
    }
  });

  it('finds nothing in a store too small for a stand', () => {
    const tiny = { ...room, fits: insideWithRoom([{ a: -2, b: 0 }, { a: 2, b: 0 }, { a: 2, b: 3 }, { a: -2, b: 3 }], 2), others: [] };
    expect(freeSpot(tiny, { a: 0, b: 1.5 })).toBeNull();
  });
});
