import type { AssetCategory } from './schemas';
import type { LoadInput, OrderKind } from './delivery-schemas';
import { loadOf, type LoadSpec } from './sizes';
import type { Cargo } from './vehicles';

// Lot 3: where each piece of a run goes in the van. Pure (no server import): the tour page, the driver link and the
// offline copy all run the same plan. Axes in cm: x from the cab wall (0) to the doors, y from left to right, z up.

export type LoadItem = { code: string; name: string; category: AssetCategory; stop: number; load: LoadSpec };
export type Placement = LoadItem & { step: number; x: number; y: number; z: number; dx: number; dy: number; dz: number };
export type LoadPlan = { placements: Placement[]; unplaced: LoadItem[]; fillPct: number; floorPct: number };

type Box = { x: number; y: number; z: number; dx: number; dy: number; dz: number };
type Placed = Box & { stop: number; top: boolean };

const SUPPORT = 0.7; // share of its base a piece needs under it when it is not on the floor
const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);

/** The ways a piece can lie: upright pieces only turn on the floor; lowest first (steadier), then shortest. */
function orientations({ l, w, h, upright }: LoadSpec): [number, number, number][] {
  const all: [number, number, number][] = upright ? [[l, w, h], [w, l, h]] : [[l, w, h], [w, l, h], [l, h, w], [h, l, w], [w, h, l], [h, w, l]];
  const seen = new Set<string>();
  return all.filter((o) => !seen.has(o.join()) && seen.add(o.join())).sort((a, b) => a[2] - b[2] || a[0] - b[0]);
}

function fits(b: Box, cargo: Cargo, placed: Placed[], stop: number) {
  if (b.x + b.dx > cargo.l || b.y + b.dy > cargo.w || b.z + b.dz > cargo.h) return false;
  let support = 0;
  for (const p of placed) {
    const ox = overlap(b.x, b.x + b.dx, p.x, p.x + p.dx);
    const oy = overlap(b.y, b.y + b.dy, p.y, p.y + p.dy);
    if (ox > 0 && oy > 0 && overlap(b.z, b.z + b.dz, p.z, p.z + p.dz) > 0) return false; // collides
    if (ox > 0 && oy > 0 && p.z + p.dz === b.z) {
      if (!p.top) return false; // nothing goes on this one
      support += ox * oy;
    }
    // Unloaded in stop order: a piece for an earlier stop must not sit behind one that stays on longer.
    const oz = overlap(b.z, b.z + b.dz, p.z, p.z + p.dz);
    if (p.stop > stop && oy > 0 && oz > 0 && p.x >= b.x + b.dx) return false;
  }
  return b.z === 0 || support >= SUPPORT * b.dx * b.dy;
}

/**
 * Greedy "extreme points" packing: the last stop's pieces go in first, against the cab wall; within a stop the biggest
 * first. Each piece takes the free spot nearest the cab, then lowest, then leftmost, in its steadiest way. A return run
 * fills up the other way round (first pick-up against the cab), and everything comes off at the depot.
 * ponytail: a greedy heuristic, not an optimal packing; plenty for a run's few dozen pieces.
 */
export function planLoad(cargo: Cargo, items: LoadItem[], kind: OrderKind = 'delivery'): LoadPlan {
  const order = [...items].sort((a, b) => (kind === 'return' ? a.stop - b.stop : b.stop - a.stop) || b.load.l * b.load.w * b.load.h - a.load.l * a.load.w * a.load.h || a.code.localeCompare(b.code));
  const placed: Placed[] = [];
  const placements: Placement[] = [];
  const unplaced: LoadItem[] = [];
  let points: { x: number; y: number; z: number }[] = [{ x: 0, y: 0, z: 0 }];

  for (const item of order) {
    let spot: Box | null = null;
    for (const p of points) {
      for (const [dx, dy, dz] of orientations(item.load)) {
        const b = { ...p, dx, dy, dz };
        if (fits(b, cargo, placed, item.stop)) { spot = b; break; }
      }
      if (spot) break;
    }
    if (!spot) { unplaced.push(item); continue; }
    placed.push({ ...spot, stop: item.stop, top: item.load.top });
    placements.push({ ...item, ...spot, step: placements.length + 1 });
    const s = spot;
    points = [...points, { x: s.x + s.dx, y: s.y, z: s.z }, { x: s.x, y: s.y + s.dy, z: s.z }, { x: s.x, y: s.y, z: s.z + s.dz }]
      .filter((q, i, all) => all.findIndex((r) => r.x === q.x && r.y === q.y && r.z === q.z) === i)
      .sort((a, b) => a.x - b.x || a.z - b.z || a.y - b.y);
  }

  const used = placements.reduce((n, p) => n + p.dx * p.dy * p.dz, 0);
  const floor = placements.reduce((n, p) => Math.max(n, p.x + p.dx), 0);
  return {
    placements,
    unplaced,
    fillPct: Math.round((used / (cargo.l * cargo.w * cargo.h)) * 100),
    floorPct: Math.round((floor / cargo.l) * 100),
  };
}

/** The plan's input from orders already on the phone (offline copy, a run being planned): stop `seq` for each order. */
export function loadFromOrders(
  kind: OrderKind,
  cargo: LoadInput['cargo'],
  stops: { orderId: string; seq: number }[],
  orders: { id: string; picked: { code: string; name: string; category: AssetCategory; load?: LoadSpec | null }[] }[],
): LoadInput {
  const byId = new Map(orders.map((o) => [o.id, o]));
  return {
    kind,
    cargo,
    items: stops.flatMap((s) => (byId.get(s.orderId)?.picked ?? []).map((a) => ({ code: a.code, name: a.name, category: a.category, stop: s.seq, load: loadOf(a) }))),
  };
}
