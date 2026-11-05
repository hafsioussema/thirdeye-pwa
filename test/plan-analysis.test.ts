import { describe, expect, it } from 'vitest';
import { analysePlan, inkMask, otsu, type PlanPixels } from '@/lib/layouts/plan-analysis';
import { layoutSchema, emptyLayout } from '@/lib/layouts/schema';
import { layoutWarnings } from '@/lib/layouts/geometry';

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

describe('shapes', () => {
  it('finds a solid column with its size', () => {
    const p = blank(); fill(p, 300, 200, 316, 216); // 0.8 m square
    const [column] = ofType(analysePlan(p, floor, namer), 'column');
    expect(column.width).toBeCloseTo(0.8, 1);
    expect(column.depth).toBeCloseTo(0.8, 1);
  });
  it('classifies outlined long boxes as shelves', () => {
    const p = blank(); for (const y of [100, 140, 180]) outline(p, 100, y, 100, 20); // 5 × 1 m
    const shelves = ofType(analysePlan(p, floor, namer), 'shelf');
    expect(shelves).toHaveLength(3);
    expect(shelves[0].width).toBeCloseTo(5, 0);
    expect(shelves[0].depth).toBeCloseTo(1, 0);
  });
  it('groups three or more aligned small boxes into a checkout bank and leaves a lone one to identify', () => {
    const p = blank();
    for (const x of [100, 140, 180, 220]) outline(p, x, 300, 30, 20); // 1.5 × 1 m, 2 m apart
    outline(p, 450, 300, 30, 20);
    const r = analysePlan(p, floor, namer);
    expect(ofType(r, 'checkout')).toHaveLength(4);
    const unknown = ofType(r, 'display');
    expect(unknown).toHaveLength(1);
    expect(unknown[0].name).toBe('unknown');
  });
  it('ignores a large room and its thin outline', () => {
    const p = blank(); outline(p, 100, 60, 400, 300);
    expect(analysePlan(p, floor, namer).objects).toEqual([]);
  });
});

describe('output', () => {
  function storePlan() {
    const p = blank(); outerWalls(p); fill(p, 300, 200, 316, 216);
    for (const y of [100, 140, 180]) outline(p, 100, y, 100, 20);
    for (const x of [100, 140, 180, 220]) outline(p, x, 300, 30, 20);
    fill(p, 600, 200, 640, 220); // touches the right edge
    return p;
  }
  it('returns valid layout objects inside the floor, the same every time', () => {
    const first = analysePlan(storePlan(), floor, namer), second = analysePlan(storePlan(), floor, namer);
    expect(second).toEqual(first);
    const layout = layoutSchema.parse({ ...emptyLayout(), objects: first.objects.map(d => d.object) });
    expect(layoutWarnings(layout).filter(w => w.startsWith('bounds:'))).toEqual([]);
    expect(first.summary).toMatchObject({ wall: 5, entrance: 1, column: 1, shelf: 3, checkout: 4 });
  });
  it('caps the result at 300 objects', () => {
    const p = blank(); // 64 × 44 m floor: 10 px per metre, 0.8 m columns
    for (let y = 4; y < 432; y += 16) for (let x = 4; x < 628; x += 16) fill(p, x, y, x + 8, y + 8);
    expect(analysePlan(p, { width: 64, depth: 44 }, namer).objects).toHaveLength(300);
  });
});

it('analyses a 1024 px plan quickly', () => {
  const p = blank(1024, 704); fill(p, 0, 0, 1024, 8); fill(p, 0, 0, 8, 704);
  const start = performance.now();
  analysePlan(p, floor, namer);
  expect(performance.now() - start).toBeLessThan(1500);
});

describe('real CAD drawing habits', () => {
  it('merges a run of compartments into one shelf', () => {
    const p = blank();
    for (let i = 0; i < 6; i++) outline(p, 100 + i * 19, 100, 20, 20); // 6 cells sharing their edges
    const r = analysePlan(p, floor, namer);
    const shelves = ofType(r, 'shelf');
    expect(shelves).toHaveLength(1);
    expect(shelves[0].width).toBeCloseTo(5.75, 0);
    expect(ofType(r, 'display')).toEqual([]);
  });
  it('merges a two-column grid of compartments into one shelf', () => {
    const p = blank();
    for (let c = 0; c < 2; c++) for (let row = 0; row < 6; row++) outline(p, 300 + c * 19, 50 + row * 19, 20, 20);
    const shelves = ofType(analysePlan(p, floor, namer), 'shelf');
    expect(shelves).toHaveLength(1);
    expect(shelves[0].depth).toBeCloseTo(5.75, 0);
  });
  it('ignores letter-sized shapes whatever the scale', () => {
    const p = blank(320, 220); // 64 × 44 m: 5 px per metre, so a 7 px hole would read as 1.4 m
    for (let x = 20; x < 300; x += 12) outline(p, x, 100, 7, 7);
    expect(analysePlan(p, { width: 64, depth: 44 }, namer).objects).toEqual([]);
  });
});
