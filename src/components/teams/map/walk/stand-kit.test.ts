import { describe, expect, it } from 'vitest';
import { STAND_TEMPLATES } from '@/lib/stores/schemas';
import { KITS, promoterAt, promoterSlots, standBlock, standPoint, textOn } from './stand-kit';

const facing = (face: { a: number; b: number }, template?: (typeof STAND_TEMPLATES)[number]) => ({ a: 10, b: 20, face, config: template ? { template } : null });

describe('stand kit', () => {
  it("turns local points with the stand: front is where it faces, right is to its right as you face it", () => {
    // Facing the entrance (-b): its front is towards smaller b, its right (as you face it) towards smaller a.
    const s = facing({ a: 0, b: -1 });
    expect(standPoint(s, 0, 1)).toEqual({ a: 10, b: 19 });
    expect(standPoint(s, 1, 0)).toEqual({ a: 11, b: 20 });
    // Facing +a: the front is +a.
    const t = facing({ a: 1, b: 0 });
    expect(standPoint(t, 0, 2)).toEqual({ a: 12, b: 20 });
  });

  it('puts an assignment-only stand as a counter, promoter behind it', () => {
    expect(promoterAt(facing({ a: 0, b: -1 }))).toEqual({ a: 10, b: 20.75 });
  });

  it('lines up to three promoters around the first spot', () => {
    expect(promoterSlots('counter', 1)).toEqual([{ x: 0, z: -0.75 }]);
    expect(promoterSlots('counter', 2).map((p) => p.x)).toEqual([-0.275, 0.275]);
    expect(promoterSlots('popup', 9)).toHaveLength(3);
  });

  it('blocks the floor under every template, with its promoters on it or at its edge', () => {
    for (const template of STAND_TEMPLATES) {
      for (const face of [{ a: 0, b: -1 }, { a: 1, b: 0 }, { a: Math.SQRT1_2, b: -Math.SQRT1_2 }]) {
        const s = facing(face, template);
        const box = standBlock(s);
        const { w, d } = KITS[template].body;
        expect(box.w * box.d).toBeGreaterThanOrEqual(w * d - 1e-9); // turned, the box only grows
        const p = promoterAt(s);
        expect(Math.abs(p.a - box.a)).toBeLessThanOrEqual(box.w / 2 + 0.35);
        expect(Math.abs(p.b - box.b)).toBeLessThanOrEqual(box.d / 2 + 0.35);
      }
    }
  });

  it('writes white on dark brand colours and near black on light ones', () => {
    expect(textOn('#E30613')).toBe('hsl(0, 0%, 100%)');
    expect(textOn('#0055A4')).toBe('hsl(0, 0%, 100%)');
    expect(textOn('#FFD200')).toBe('hsl(0, 0%, 8%)');
    expect(textOn('#F5F5F5')).toBe('hsl(0, 0%, 8%)');
  });
});
