import { describe, expect, it } from 'vitest';
import { analysePlan, inkMask, otsu, type PlanPixels } from '@/lib/layouts/plan-analysis';

// 640 × 440 px over a 32 × 22 m floor: 20 px per metre on both axes.
export function blank(width = 640, height = 440): PlanPixels {
  return { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) };
}
export function fill(p: PlanPixels, x0: number, y0: number, x1: number, y1: number) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * p.width + x) * 4; p.data[i] = p.data[i + 1] = p.data[i + 2] = 0; }
}
export function outline(p: PlanPixels, x0: number, y0: number, w: number, h: number) {
  fill(p, x0, y0, x0 + w, y0 + 1); fill(p, x0, y0 + h - 1, x0 + w, y0 + h);
  fill(p, x0, y0, x0 + 1, y0 + h); fill(p, x0 + w - 1, y0, x0 + w, y0 + h);
}
export function outerWalls(p: PlanPixels) {
  fill(p, 0, 0, 640, 6);                       // top
  fill(p, 0, 434, 260, 440); fill(p, 320, 434, 640, 440); // bottom with a 3 m gap (260..320)
  fill(p, 0, 0, 6, 440); fill(p, 634, 0, 640, 440);       // left, right
}
const floor = { width: 32, depth: 22 };
export const namer = (type: string, n: number, unknown: boolean) => unknown ? 'unknown' : `${type} ${n}`;
const ofType = (r: ReturnType<typeof analysePlan>, type: string) => r.objects.filter(d => d.object.type === type).map(d => d.object);

describe('binarisation', () => {
  it('separates ink from background and ignores a blank page', () => {
    const p = blank(); fill(p, 10, 10, 20, 20);
    expect(inkMask(p).reduce((a, b) => a + b, 0)).toBe(100);
    expect(inkMask(blank()).reduce((a, b) => a + b, 0)).toBe(0);
    expect(otsu(new Uint8Array([0, 0, 255, 255]))).toBe(0);
  });
});

describe('walls and entrances', () => {
  it('finds the outer walls with their real length and the entrance gap', () => {
    const p = blank(); outerWalls(p);
    const r = analysePlan(p, floor, namer);
    const walls = ofType(r, 'wall');
    expect(walls).toHaveLength(5);
    expect(Math.max(...walls.map(w => w.width))).toBeCloseTo(32, 0);
    expect(walls.every(w => w.provenance === 'detected' && w.id.startsWith('scan:'))).toBe(true);
    const [entrance] = ofType(r, 'entrance');
    expect(entrance.width).toBeCloseTo(3, 0);
    expect(entrance.x).toBeCloseTo(-1.5, 0);
    expect(entrance.z).toBeGreaterThan(10);
  });
  it('ignores scattered noise', () => {
    const p = blank();
    let seed = 3; const rand = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    for (let i = 0; i < 60; i++) { const x = rand(640), y = rand(440); fill(p, x, y, x + 1, y + 1); }
    expect(analysePlan(p, floor, namer).objects).toEqual([]);
  });
});
