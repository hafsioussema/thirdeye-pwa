import { finish, type Candidate, type DetectedType, type Floor, type Namer, type PlanAnalysis, type PlanPixels } from './plan-analysis';

/** Must equal ml/synth/classes.py. Never reorder: the order is baked into trained models. */
export const MODEL_CLASSES = ['shelf', 'checkout', 'cold', 'wall', 'column', 'entrance'] as const;
const TYPE_OF: Record<(typeof MODEL_CLASSES)[number], DetectedType> = { shelf: 'shelf', checkout: 'checkout', cold: 'fridge', wall: 'wall', column: 'column', entrance: 'entrance' };
export const TILE = 640, OVERLAP = 128, PAD = 114, MAX_MODEL_SIDE = 2048, SCORE_THRESHOLD = 0.4, NMS_IOU = 0.5;
export interface RawBox { cls: number; score: number; x0: number; y0: number; x1: number; y1: number }

/** Same as ml/synth/tiles.py tile_origins. */
export function tileOrigins(size: number, tile = TILE, overlap = OVERLAP): number[] {
  if (size <= tile) return [0];
  const stride = tile - overlap, starts: number[] = [];
  for (let s = 0; s < size - tile; s += stride) starts.push(s);
  starts.push(size - tile);
  return [...new Set(starts)].sort((a, b) => a - b);
}

/** YOLOX input for one tile: BGR planes, values 0..255, 114 outside the plan. */
export function tileTensor(p: PlanPixels, tx: number, ty: number, tile = TILE): Float32Array {
  const plane = tile * tile, out = new Float32Array(3 * plane).fill(PAD);
  for (let y = 0; y < tile && ty + y < p.height; y++) {
    for (let x = 0; x < tile && tx + x < p.width; x++) {
      const i = ((ty + y) * p.width + tx + x) * 4, j = y * tile + x;
      out[j] = p.data[i + 2];
      out[plane + j] = p.data[i + 1];
      out[2 * plane + j] = p.data[i];
    }
  }
  return out;
}

/** Decoded YOLOX rows [cx, cy, w, h, objectness, ...classes] of one tile, shifted to plan pixels. */
export function decodeTile(output: ArrayLike<number>, rows: number, classes: number, tx: number, ty: number, threshold = SCORE_THRESHOLD): RawBox[] {
  const boxes: RawBox[] = [], stride = 5 + classes;
  for (let r = 0; r < rows; r++) {
    const o = r * stride, objectness = output[o + 4];
    if (objectness < threshold) continue;
    let cls = 0, best = output[o + 5];
    for (let c = 1; c < classes; c++) if (output[o + 5 + c] > best) { best = output[o + 5 + c]; cls = c; }
    const score = objectness * best;
    if (score < threshold) continue;
    const cx = output[o] + tx, cy = output[o + 1] + ty, w = output[o + 2], h = output[o + 3];
    boxes.push({ cls, score, x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 });
  }
  return boxes;
}

export function iou(a: RawBox, b: RawBox): number {
  const ix = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)), iy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const inter = ix * iy, union = (a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - inter;
  return union > 0 ? inter / union : 0;
}

/** Class-wise non-maximum suppression: removes duplicates from overlapping tiles. */
export function nms(boxes: RawBox[], threshold = NMS_IOU): RawBox[] {
  const kept: RawBox[] = [];
  for (const b of [...boxes].sort((p, q) => q.score - p.score)) {
    if (kept.every(k => k.cls !== b.cls || iou(k, b) < threshold)) kept.push(b);
  }
  return kept;
}

/** Pixel boxes on the plan image (stretched over the floor) to reviewed layout objects. */
export function boxesToAnalysis(boxes: RawBox[], size: { width: number; height: number }, floor: Floor, name: Namer): PlanAnalysis {
  const pxX = size.width / floor.width, pxZ = size.height / floor.depth;
  const candidates: Candidate[] = boxes.filter(b => b.cls >= 0 && b.cls < MODEL_CLASSES.length).map(b => {
    const w = (b.x1 - b.x0) / pxX, d = (b.y1 - b.y0) / pxZ, vertical = d > w;
    return {
      type: TYPE_OF[MODEL_CLASSES[b.cls]],
      x: ((b.x0 + b.x1) / 2 / size.width - 0.5) * floor.width,
      z: ((b.y0 + b.y1) / 2 / size.height - 0.5) * floor.depth,
      width: vertical ? d : w, depth: vertical ? w : d, rotation: vertical ? Math.PI / 2 : 0,
      confidence: b.score, unknown: false,
    };
  });
  return finish(candidates, floor, name);
}
