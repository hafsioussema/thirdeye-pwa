import { makeObject, type LayoutObject } from './schema';

/** RGBA pixels, same layout as ImageData. */
export interface PlanPixels { width: number; height: number; data: Uint8ClampedArray }
/** Floor size in metres; the blueprint is drawn stretched over the whole floor. */
export interface Floor { width: number; depth: number }
export type DetectedType = 'wall' | 'entrance' | 'column' | 'shelf' | 'checkout' | 'fridge' | 'display';
export type Namer = (type: DetectedType, index: number, unknown: boolean) => string;
export interface DetectedObject { object: LayoutObject; confidence: number }
export interface PlanAnalysis { objects: DetectedObject[]; summary: Partial<Record<DetectedType, number>> }

export const MAX_ANALYSIS_SIDE = 1024;
export const MIN_CONFIDENCE = 0.35;
export const MAX_DETECTED = 300;

export interface Candidate { type: DetectedType; x: number; z: number; width: number; depth: number; rotation: number; confidence: number; unknown: boolean }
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

interface Box { minX: number; minY: number; maxX: number; maxY: number; pixels: number }

/** 4-connected regions of pixels for which `include` is true. */
function regions(width: number, height: number, include: (i: number) => boolean, seen = new Uint8Array(width * height)): Box[] {
  const boxes: Box[] = [], stack: number[] = [];
  for (let start = 0; start < width * height; start++) {
    if (seen[start] || !include(start)) continue;
    seen[start] = 1; stack.push(start);
    const box: Box = { minX: width, minY: height, maxX: -1, maxY: -1, pixels: 0 };
    while (stack.length) {
      const i = stack.pop()!, x = i % width, y = (i - x) / width;
      box.pixels++;
      if (x < box.minX) box.minX = x;
      if (x > box.maxX) box.maxX = x;
      if (y < box.minY) box.minY = y;
      if (y > box.maxY) box.maxY = y;
      if (x > 0 && !seen[i - 1] && include(i - 1)) { seen[i - 1] = 1; stack.push(i - 1); }
      if (x < width - 1 && !seen[i + 1] && include(i + 1)) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && !seen[i - width] && include(i - width)) { seen[i - width] = 1; stack.push(i - width); }
      if (y < height - 1 && !seen[i + width] && include(i + width)) { seen[i + width] = 1; stack.push(i + width); }
    }
    boxes.push(box);
  }
  return boxes;
}

/** Pixels reachable from the image border through pixels where `include` is true. */
function floodFromBorder(width: number, height: number, include: (i: number) => boolean): Uint8Array {
  const n = width * height, seen = new Uint8Array(n), stack: number[] = [];
  const seed = (i: number) => { if (!seen[i] && include(i)) { seen[i] = 1; stack.push(i); } };
  for (let x = 0; x < width; x++) { seed(x); seed((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { seed(y * width); seed(y * width + width - 1); }
  while (stack.length) {
    const i = stack.pop()!, x = i % width;
    if (x > 0) seed(i - 1);
    if (x < width - 1) seed(i + 1);
    if (i >= width) seed(i - width);
    if (i + width < n) seed(i + width);
  }
  return seen;
}

/** Size rules in metres. Checkouts are confirmed only in a row of three or more (see groupCheckouts). */
function classify(w: number, d: number, solid: boolean): Pick<Candidate, 'type' | 'confidence' | 'unknown'> | null {
  const long = Math.max(w, d), short = Math.min(w, d);
  if (solid && long >= 0.3 && long <= 1.2 && short >= 0.75 * long) return { type: 'column', confidence: 0.8, unknown: false };
  if (long >= 2 && long >= 2.5 * short && short >= 0.6 && short <= 2) return { type: 'shelf', confidence: 0.75, unknown: false };
  if (long >= 1 && long <= 2.5 && short >= 0.6 && short <= 1.5) return { type: 'checkout', confidence: 0.5, unknown: false };
  if (short >= 0.3 && long <= 6) return { type: 'display', confidence: 0.4, unknown: true };
  return null;
}

/** A checkout candidate stays a checkout only in a row of 3+ similar boxes, centres at most 4 m apart. */
function groupCheckouts(items: Candidate[]): Candidate[] {
  const pool = items.filter(c => c.type === 'checkout');
  const similar = (a: Candidate, b: Candidate) => {
    const size = Math.max(a.width, a.depth, b.width, b.depth);
    return Math.abs(a.width - b.width) <= 0.25 * size && Math.abs(a.depth - b.depth) <= 0.25 * size;
  };
  const chainOf = (c: Candidate, axis: 'x' | 'z') => {
    const across = axis === 'x' ? 'z' : 'x';
    const mates = pool.filter(m => Math.abs(m[across] - c[across]) <= 0.5 && similar(m, c)).sort((a, b) => a[axis] - b[axis]);
    const chains: Candidate[][] = [[]];
    for (const m of mates) {
      const chain = chains[chains.length - 1], last = chain[chain.length - 1];
      if (last && m[axis] - last[axis] > 4) chains.push([m]); else chain.push(m);
    }
    return chains.find(ch => ch.includes(c)) ?? [c];
  };
  return items.map(c => c.type !== 'checkout' ? c
    : Math.max(chainOf(c, 'x').length, chainOf(c, 'z').length) >= 3 ? { ...c, confidence: 0.7 }
    : { ...c, type: 'display', confidence: 0.4, unknown: true });
}

/** Pixel bounds of a candidate shape (x1, y1 exclusive). */
interface PxBox { x0: number; y0: number; x1: number; y1: number; solid: boolean }
/** Shapes smaller than this on their short side are text, hatching or icons, whatever the scale. */
export const MIN_SHAPE_PX = 8;

/**
 * CAD plans draw shelves as strips of compartments. Outlined cells that line up and touch
 * (within `tol` px) are merged, repeatedly, so a strip or a grid becomes one shape.
 */
function mergeCells(boxes: PxBox[], tol = 3): PxBox[] {
  const solid = boxes.filter(b => b.solid), cells = boxes.filter(b => !b.solid);
  if (cells.length > 1500) return boxes; // keep worst cases fast; such plans are noise
  for (let merged = true; merged;) {
    merged = false;
    search: for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) {
      const a = cells[i], b = cells[j];
      const row = Math.abs(a.y0 - b.y0) <= tol && Math.abs(a.y1 - b.y1) <= tol && Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1) <= tol;
      const column = Math.abs(a.x0 - b.x0) <= tol && Math.abs(a.x1 - b.x1) <= tol && Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1) <= tol;
      if (!row && !column) continue;
      cells[i] = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1), solid: false };
      cells.splice(j, 1);
      merged = true;
      break search;
    }
  }
  return [...solid, ...cells];
}

const ORDER: DetectedType[] = ['wall', 'entrance', 'column', 'shelf', 'checkout', 'fridge', 'display'];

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
  // Shapes are looked for without the wall pixels, so walls are not counted twice.
  const rest = mask.slice();
  for (const b of wallBands) {
    for (let l = b.from; l <= b.to; l++) for (let a = b.start; a <= b.end; a++) rest[b.horizontal ? l * W + a : a * W + l] = 0;
  }
  const boxes: PxBox[] = [];
  // Filled shapes (columns, solid shelves).
  for (const b of regions(W, H, i => rest[i] === 1)) {
    const area = (b.maxX - b.minX + 1) * (b.maxY - b.minY + 1);
    if (b.pixels / area >= 0.8) boxes.push({ x0: b.minX, y0: b.minY, x1: b.maxX + 1, y1: b.maxY + 1, solid: true });
  }
  // Outlined shapes: background areas that the outside cannot reach. Large ones are rooms.
  const outside = floodFromBorder(W, H, i => !mask[i]);
  for (const b of regions(W, H, i => !mask[i] && !outside[i])) {
    const area = (b.maxX - b.minX + 1) * (b.maxY - b.minY + 1);
    if (b.pixels > 0.15 * W * H || b.pixels / area < 0.8) continue;
    boxes.push({ x0: b.minX - 1, y0: b.minY - 1, x1: b.maxX + 2, y1: b.maxY + 2, solid: false }); // include the outline
  }
  const shapes: Candidate[] = [];
  for (const box of mergeCells(boxes)) {
    if (Math.min(box.x1 - box.x0, box.y1 - box.y0) < MIN_SHAPE_PX) continue; // letters, hatching, icons
    const w = (box.x1 - box.x0) / pxX, d = (box.y1 - box.y0) / pxZ, kind = classify(w, d, box.solid);
    if (kind) shapes.push({ ...kind, x: toX((box.x0 + box.x1) / 2), z: toZ((box.y0 + box.y1) / 2), width: w, depth: d, rotation: 0 });
  }
  const candidates: Candidate[] = [...walls, ...entrances(walls), ...groupCheckouts(shapes)];
  return finish(candidates, floor, name);
}

export function finish(candidates: Candidate[], floor: Floor, name: Namer): PlanAnalysis {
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
