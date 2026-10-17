// Walking inside the store: a grid of free and blocked cells, shortest paths through the aisles (A*), and the order of
// the manager's round. Plan metres (a across, b into the store), no three.js, so it is unit tested.
import { inside } from "@/lib/teams/outline";
import type { AB } from "../store-floor";
import { COUNTER, type Interior, type WalkStand } from "./interior";

export type Grid = { minA: number; minB: number; cell: number; cols: number; rows: number; blocked: Uint8Array };

/** How far a walker keeps from walls, shelves and counters. */
const BODY = 0.35;
/** The camera stops this far in front of a stand, facing its promoter. */
const STOP = 3.3;

export function walkGrid(interior: Interior, cell = 0.5): Grid {
  const { minA, maxA, minB, maxB } = interior.extent;
  const cols = Math.ceil((maxA - minA) / cell) + 1;
  const rows = Math.ceil((maxB - minB) / cell) + 1;
  const blocked = new Uint8Array(cols * rows);
  const ring = interior.outline.map((p) => [p.a, p.b] as [number, number]);
  const pad = BODY + 0.1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = minA + c * cell;
      const b = minB + r * cell;
      const ok = [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]].every(([da, db]) => inside(ring, [a + da, b + db]));
      if (!ok) blocked[r * cols + c] = 1;
    }
  }
  const block = (x: { a: number; b: number; w: number; d: number }) => {
    const c0 = Math.max(0, Math.floor((x.a - x.w / 2 - BODY - minA) / cell));
    const c1 = Math.min(cols - 1, Math.ceil((x.a + x.w / 2 + BODY - minA) / cell));
    const r0 = Math.max(0, Math.floor((x.b - x.d / 2 - BODY - minB) / cell));
    const r1 = Math.min(rows - 1, Math.ceil((x.b + x.d / 2 + BODY - minB) / cell));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) blocked[r * cols + c] = 1;
  };
  for (const g of interior.gondolas) block({ ...g, d: g.d + 0.8 }); // with their end caps
  for (const x of [...interior.fridges, ...interior.checkouts]) block(x);
  // A stand: its counter and the promoter behind it.
  for (const s of interior.stands) block({ a: s.a - s.face.a * 0.3, b: s.b - s.face.b * 0.3, w: COUNTER.w + 0.6, d: COUNTER.w + 0.6 });
  return { minA, minB, cell, cols, rows, blocked };
}

const cellOf = (g: Grid, p: AB) => ({ c: Math.round((p.a - g.minA) / g.cell), r: Math.round((p.b - g.minB) / g.cell) });
const pointOf = (g: Grid, c: number, r: number): AB => ({ a: g.minA + c * g.cell, b: g.minB + r * g.cell });
const free = (g: Grid, c: number, r: number) => c >= 0 && r >= 0 && c < g.cols && r < g.rows && !g.blocked[r * g.cols + c];

export const isFree = (g: Grid, p: AB) => {
  const { c, r } = cellOf(g, p);
  return free(g, c, r);
};

/** The free point nearest to `p` (rings of cells around it), or null if the whole store is blocked. */
export function nearestFree(g: Grid, p: AB): AB | null {
  const { c, r } = cellOf(g, p);
  if (free(g, c, r)) return pointOf(g, c, r);
  for (let k = 1; k < Math.max(g.cols, g.rows); k++) {
    let best: { c: number; r: number; d: number } | null = null;
    for (let dr = -k; dr <= k; dr++) {
      for (let dc = -k; dc <= k; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== k || !free(g, c + dc, r + dr)) continue;
        const d = dc * dc + dr * dr;
        if (!best || d < best.d) best = { c: c + dc, r: r + dr, d };
      }
    }
    if (best) return pointOf(g, best.c, best.r);
  }
  return null;
}

/** Nothing blocks the straight line from p to q. */
export function lineFree(g: Grid, p: AB, q: AB): boolean {
  const steps = Math.ceil(Math.hypot(q.a - p.a, q.b - p.b) / (g.cell / 3));
  for (let i = 0; i <= steps; i++) {
    const t = steps ? i / steps : 0;
    if (!isFree(g, { a: p.a + (q.a - p.a) * t, b: p.b + (q.b - p.b) * t })) return false;
  }
  return true;
}

/**
 * Shortest walk from `from` to `to` through free cells (A*, 8 directions, no cutting corners), straightened where the
 * way is clear. Starts and ends on the nearest free points. Null when `to` can't be reached.
 */
export function findPath(g: Grid, from: AB, to: AB): AB[] | null {
  const s = nearestFree(g, from);
  const e = nearestFree(g, to);
  if (!s || !e) return null;
  const start = cellOf(g, s);
  const end = cellOf(g, e);
  const n = g.cols * g.rows;
  const cost = new Float32Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const id = (c: number, r: number) => r * g.cols + c;
  const h = (c: number, r: number) => {
    const dx = Math.abs(c - end.c);
    const dy = Math.abs(r - end.r);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  // Binary heap of [priority, cell].
  const heap: [number, number][] = [];
  const push = (item: [number, number]) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };

  const startId = id(start.c, start.r);
  const endId = id(end.c, end.r);
  cost[startId] = 0;
  push([h(start.c, start.r), startId]);
  while (heap.length) {
    const [, cur] = pop();
    if (cur === endId) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    const c = cur % g.cols;
    const r = (cur - c) / g.cols;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if ((!dc && !dr) || !free(g, c + dc, r + dr)) continue;
        if (dc && dr && (!free(g, c + dc, r) || !free(g, c, r + dr))) continue; // no cutting corners
        const next = id(c + dc, r + dr);
        const step = cost[cur] + (dc && dr ? Math.SQRT2 : 1);
        if (step < cost[next]) {
          cost[next] = step;
          prev[next] = cur;
          push([step + h(c + dc, r + dr), next]);
        }
      }
    }
  }
  if (startId !== endId && prev[endId] === -1) return null;

  const cells: AB[] = [];
  for (let cur = endId; cur !== -1; cur = cur === startId ? -1 : prev[cur]) {
    const c = cur % g.cols;
    cells.push(pointOf(g, c, (cur - c) / g.cols));
  }
  cells.reverse();
  // Straighten: from each kept point, jump to the furthest point still in plain sight.
  const path: AB[] = [cells[0]];
  let i = 0;
  while (i < cells.length - 1) {
    let j = cells.length - 1;
    while (j > i + 1 && !lineFree(g, cells[i], cells[j])) j--;
    path.push(cells[j]);
    i = j;
  }
  return path;
}

/** Length of a path, in metres. */
export const pathLength = (path: AB[]) => path.slice(1).reduce((n, p, i) => n + Math.hypot(p.a - path[i].a, p.b - path[i].b), 0);

/** Where the promoter of a stand stands: behind the counter. */
export const promoterAt = (s: WalkStand): AB => ({ a: s.a - s.face.a * 0.75, b: s.b - s.face.b * 0.75 });

/** Where the round stops for a stand: in front of the counter, facing its promoter. */
export function standStop(g: Grid, s: WalkStand): { at: AB; look: AB } {
  const ideal = { a: s.a + s.face.a * STOP, b: s.b + s.face.b * STOP };
  return { at: nearestFree(g, ideal) ?? ideal, look: promoterAt(s) };
}

/** The order to visit `points` from `start` that walks least in a straight line (nearest neighbour, then 2-opt). */
export function roundOrder(start: AB, points: AB[]): number[] {
  const d = (p: AB, q: AB) => Math.hypot(p.a - q.a, p.b - q.b);
  const order: number[] = [];
  const left = new Set(points.map((_, i) => i));
  let at = start;
  while (left.size) {
    let best = -1;
    for (const i of left) if (best < 0 || d(at, points[i]) < d(at, points[best])) best = i;
    order.push(best);
    left.delete(best);
    at = points[best];
  }
  const total = (o: number[]) => o.reduce((n, i, k) => n + d(k ? points[o[k - 1]] : start, points[i]), 0);
  for (let improved = true; improved; ) {
    improved = false;
    for (let i = 0; i < order.length - 1; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const next = [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)];
        if (total(next) < total(order) - 1e-9) {
          order.splice(0, order.length, ...next);
          improved = true;
        }
      }
    }
  }
  return order;
}
