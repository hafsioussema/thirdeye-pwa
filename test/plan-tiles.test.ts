import { describe, expect, it } from 'vitest';
import { boxesToAnalysis, decodeTile, nms, tileOrigins, tileTensor, type RawBox } from '@/lib/layouts/plan-tiles';

const namer = (type: string, n: number) => `${type} ${n}`;

describe('tiling', () => {
  it('matches the Python tiling exactly', () => {
    expect(tileOrigins(640)).toEqual([0]);
    expect(tileOrigins(500)).toEqual([0]);
    expect(tileOrigins(1000)).toEqual([0, 360]);
    expect(tileOrigins(2000)).toEqual([0, 512, 1024, 1360]);
  });
  it('builds a BGR planar tensor padded with 114', () => {
    const pixels = { width: 2, height: 1, data: new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]) };
    const t = tileTensor(pixels, 0, 0, 4);
    expect([t[0], t[1], t[2]]).toEqual([30, 60, 114]); // blue plane
    expect([t[16], t[17]]).toEqual([20, 50]);          // green plane
    expect([t[32], t[33]]).toEqual([10, 40]);          // red plane
  });
});

describe('decoding', () => {
  it('keeps confident rows, picks the best class and shifts to plan pixels', () => {
    const rows = [
      [320, 200, 300, 40, 0.9, 0.95, 0, 0, 0, 0, 0],
      [100, 100, 10, 10, 0.2, 0.9, 0, 0, 0, 0, 0],
      [50, 60, 20, 30, 0.9, 0, 0, 0.8, 0, 0, 0],
    ].flat();
    const boxes = decodeTile(rows, 3, 6, 100, 10);
    expect(boxes).toHaveLength(2);
    expect(boxes[0]).toMatchObject({ cls: 0, x0: 270, y0: 190, x1: 570, y1: 230 });
    expect(boxes[0].score).toBeCloseTo(0.855);
    expect(boxes[1].cls).toBe(2);
  });
  it('merges duplicates of the same class across tiles only', () => {
    const a: RawBox = { cls: 0, score: 0.9, x0: 0, y0: 0, x1: 100, y1: 20 };
    const b: RawBox = { ...a, score: 0.8, x0: 5 };
    const c: RawBox = { ...a, cls: 1, score: 0.7 };
    expect(nms([b, a, c])).toEqual([a, c]);
  });
});

describe('boxes to layout objects', () => {
  it('converts pixels to metres, maps cold to fridge and turns tall boxes', () => {
    const boxes: RawBox[] = [
      { cls: 0, score: 0.855, x0: 170, y0: 180, x1: 470, y1: 220 },
      { cls: 2, score: 0.8, x0: 180, y0: 365, x1: 220, y1: 435 },
    ];
    const { objects } = boxesToAnalysis(boxes, { width: 640, height: 440 }, { width: 32, depth: 22 }, namer);
    const shelf = objects.find(d => d.object.type === 'shelf')!.object;
    expect([shelf.x, shelf.z, shelf.width, shelf.depth, shelf.rotation]).toEqual([0, -1, 15, 2, 0]);
    const cold = objects.find(d => d.object.type === 'fridge')!.object;
    expect([cold.x, cold.width, cold.depth]).toEqual([-6, 3.5, 2]);
    expect(cold.rotation).toBeCloseTo(Math.PI / 2);
    expect(objects.every(d => d.object.provenance === 'detected' && d.object.id.startsWith('scan:'))).toBe(true);
  });
});
