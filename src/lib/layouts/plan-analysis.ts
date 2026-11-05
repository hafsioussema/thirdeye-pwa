import { makeObject, type LayoutObject } from './schema';

/** RGBA pixels, same layout as ImageData. */
export interface PlanPixels { width: number; height: number; data: Uint8ClampedArray }
/** Floor size in metres; the blueprint is drawn stretched over the whole floor. */
export interface Floor { width: number; depth: number }
export type DetectedType = 'wall' | 'entrance' | 'column' | 'shelf' | 'checkout' | 'display';
export type Namer = (type: DetectedType, index: number, unknown: boolean) => string;
export interface DetectedObject { object: LayoutObject; confidence: number }
export interface PlanAnalysis { objects: DetectedObject[]; summary: Partial<Record<DetectedType, number>> }

export const MAX_ANALYSIS_SIDE = 1024;
export const MIN_CONFIDENCE = 0.35;
export const MAX_DETECTED = 300;

interface Candidate { type: DetectedType; x: number; z: number; width: number; depth: number; rotation: number; confidence: number; unknown: boolean }
interface Band { horizontal: boolean; start: number; end: number; from: number; to: number }

/** Otsu's threshold: the grey level that best separates dark ink from the background. */
export function otsu(gray: Uint8Array): number {
  const hist = new Array<number>(256).fill(0);
  for (const v of gray) hist[v]++;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = -1, threshold = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = gray.length - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const between = wB * wF * (sumB / wB - (sum - sumB) / wF) ** 2;
    if (between > best) { best = between; threshold = t; }
  }
  return threshold;
}

/** 1 where the plan is drawn (dark), 0 on the background. Transparent pixels count as background. */
export function inkMask(p: PlanPixels): Uint8Array {
  const n = p.width * p.height, gray = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const a = p.data[i * 4 + 3] / 255;
    const lum = 0.299 * p.data[i * 4] + 0.587 * p.data[i * 4 + 1] + 0.114 * p.data[i * 4 + 2];
    gray[i] = Math.round(lum * a + 255 * (1 - a));
  }
  const t = otsu(gray), mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = gray[i] <= t ? 1 : 0;
  return mask;
}

/** Straight thick strokes: runs of ink at least `minLength` long, stacked over `minThick..maxThick` lines. */
function bands(mask: Uint8Array, width: number, height: number, horizontal: boolean, minLength: number, minThick: number, maxThick: number): Band[] {
  const along = horizontal ? width : height, lines = horizontal ? height : width;
  const at = (a: number, l: number) => mask[horizontal ? l * width + a : a * width + l];
  let active: Band[] = [];
  const done: Band[] = [];
  for (let l = 0; l < lines; l++) {
    const next: Band[] = [];
    for (let a = 0; a < along;) {
      if (!at(a, l)) { a++; continue; }
      const s = a;
      while (a < along && at(a, l)) a++;
      if (a - s < minLength) continue;
      const e = a - 1, band = active.find(b => Math.abs(b.start - s) <= 2 && Math.abs(b.end - e) <= 2);
      if (band) { band.start = Math.min(band.start, s); band.end = Math.max(band.end, e); band.to = l; active = active.filter(b => b !== band); next.push(band); }
      else next.push({ horizontal, start: s, end: e, from: l, to: l });
    }
    done.push(...active);
    active = next;
  }
  done.push(...active);
  return done.filter(b => b.to - b.from + 1 >= minThick && b.to - b.from + 1 <= maxThick);
}

/** Gaps of 1.5 to 15 m in the outermost walls become entrances. */
function entrances(walls: Candidate[]): Candidate[] {
  const out: Candidate[] = [];
  const horizontal = walls.filter(w => w.rotation === 0), vertical = walls.filter(w => w.rotation !== 0);
  const sides: Array<{ list: Candidate[]; along: 'x' | 'z'; across: 'x' | 'z'; span: [number, number] | null }> = [];
  const span = (list: Candidate[], key: 'x' | 'z'): [number, number] | null => list.length ? [Math.min(...list.map(w => w[key])), Math.max(...list.map(w => w[key]))] : null;
  for (const [list, across, along, edgeList] of [[horizontal, 'z', 'x', vertical], [vertical, 'x', 'z', horizontal]] as const) {
    if (!list.length) continue;
    const lo = Math.min(...list.map(w => w[across])), hi = Math.max(...list.map(w => w[across]));
    for (const edge of hi - lo > 1 ? [lo, hi] : [lo]) sides.push({ list: list.filter(w => Math.abs(w[across] - edge) <= 1), along, across, span: span([...edgeList], along) });
  }
  for (const side of sides) {
    const segs = side.list.map(w => ({ a: w[side.along] - w.width / 2, b: w[side.along] + w.width / 2, across: w[side.across], thick: w.depth })).sort((p, q) => p.a - q.a);
    const across = segs.reduce((s, g) => s + g.across, 0) / segs.length, thick = Math.max(0.3, ...segs.map(g => g.thick));
    const points: Array<[number, number]> = [];
    if (side.span && segs[0].a - side.span[0] >= 1.5) points.push([side.span[0], segs[0].a]);
    for (let i = 1; i < segs.length; i++) points.push([Math.max(...segs.slice(0, i).map(g => g.b)), segs[i].a]);
    if (side.span && side.span[1] - Math.max(...segs.map(g => g.b)) >= 1.5) points.push([Math.max(...segs.map(g => g.b)), side.span[1]]);
    for (const [a, b] of points) {
      const gap = b - a;
      if (gap < 1.5 || gap > 15) continue;
      const mid = (a + b) / 2, rotation = side.along === 'x' ? 0 : Math.PI / 2;
      out.push({ type: 'entrance', x: side.along === 'x' ? mid : across, z: side.along === 'x' ? across : mid, width: gap, depth: thick, rotation, confidence: 0.6, unknown: false });
    }
  }
  return out;
}

const round = (v: number) => Math.round(v * 100) / 100;
function clampToFloor(c: Candidate, floor: Floor): Candidate {
  const vertical = c.rotation !== 0;
  const width = round(Math.max(0.1, Math.min(c.width, vertical ? floor.depth : floor.width)));
  const depth = round(Math.max(0.1, Math.min(c.depth, vertical ? floor.width : floor.depth)));
  const hx = (vertical ? depth : width) / 2, hz = (vertical ? width : depth) / 2;
  const limit = (v: number, half: number, size: number) => round(Math.min(size / 2 - half, Math.max(-size / 2 + half, v)));
  return { ...c, width, depth, x: limit(c.x, hx, floor.width), z: limit(c.z, hz, floor.depth) };
}

const ORDER: DetectedType[] = ['wall', 'entrance', 'column', 'shelf', 'checkout', 'display'];

/** Reads a plan image and returns layout objects to review. Pure: no DOM, same input gives the same output. */
export function analysePlan(pixels: PlanPixels, floor: Floor, name: Namer): PlanAnalysis {
  const { width: W, height: H } = pixels;
  const pxX = W / floor.width, pxZ = H / floor.depth;
  const toX = (px: number) => (px / W - 0.5) * floor.width, toZ = (py: number) => (py / H - 0.5) * floor.depth;
  const mask = inkMask(pixels);
  const thick = (px: number) => [Math.max(3, Math.round(0.12 * px)), Math.max(3, Math.round(0.5 * px))] as const;
  const [minH, maxH] = thick(pxZ), [minV, maxV] = thick(pxX);
  const wallBands = [...bands(mask, W, H, true, 1.5 * pxX, minH, maxH), ...bands(mask, W, H, false, 1.5 * pxZ, minV, maxV)];
  const walls: Candidate[] = wallBands.map(b => b.horizontal
    ? { type: 'wall', x: toX((b.start + b.end + 1) / 2), z: toZ((b.from + b.to + 1) / 2), width: (b.end - b.start + 1) / pxX, depth: (b.to - b.from + 1) / pxZ, rotation: 0, confidence: 0.8, unknown: false }
    : { type: 'wall', x: toX((b.from + b.to + 1) / 2), z: toZ((b.start + b.end + 1) / 2), width: (b.end - b.start + 1) / pxZ, depth: (b.to - b.from + 1) / pxX, rotation: Math.PI / 2, confidence: 0.8, unknown: false });
  const candidates: Candidate[] = [...walls, ...entrances(walls)];
  return finish(candidates, floor, name);
}

function finish(candidates: Candidate[], floor: Floor, name: Namer): PlanAnalysis {
  const kept = candidates.filter(c => c.confidence >= MIN_CONFIDENCE).map(c => clampToFloor(c, floor))
    .sort((a, b) => b.confidence - a.confidence || a.z - b.z || a.x - b.x).slice(0, MAX_DETECTED)
    .sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type) || a.z - b.z || a.x - b.x);
  const counts: Partial<Record<DetectedType, number>> = {};
  const objects = kept.map((c, i): DetectedObject => {
    const n = (counts[c.type] = (counts[c.type] ?? 0) + 1);
    return { confidence: c.confidence, object: { ...makeObject(c.type, `scan:${i + 1}`, name(c.type, n, c.unknown), c.x, c.z), width: c.width, depth: c.depth, rotation: c.rotation, provenance: 'detected' } };
  });
  return { objects, summary: counts };
}
