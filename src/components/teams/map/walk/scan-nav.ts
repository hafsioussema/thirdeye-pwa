// Walking in a 3D scan of the real store: the scan's points (splat centres or mesh vertices) placed with the store's
// alignment, the floor found in them, and a walking grid where shelves and walls are whatever stands between knee and
// head height. Plan metres like the drawn store (a = x across, b = -z into the store); no three.js, unit tested.
import type { ScanTransform } from "@/lib/stores/schemas";
import type { Room } from "../placement";
import type { AB } from "../store-floor";
import { STAND_GAP, type WalkStand } from "./interior";
import { type Grid, isFree } from "./nav";

/** Rotation that brings the file's up axis to +y (about x). */
const upAngle = (up: ScanTransform["up"]) => (up === "z" ? -Math.PI / 2 : up === "-y" ? Math.PI : 0);

/**
 * File points [x, y, z, x, y, z...] to scene points, as the scene draws the scan: up axis to +y, scale, turn about
 * the vertical, then the offset. At most `max` points (evenly sampled), enough for the floor and the grid.
 */
export function placePoints(raw: Float32Array, t: ScanTransform, max = 600_000): Float32Array {
  const n = raw.length / 3;
  const step = Math.max(1, Math.floor(n / max));
  const out = new Float32Array(Math.ceil(n / step) * 3);
  const u = upAngle(t.up);
  const [cu, su] = [Math.cos(u), Math.sin(u)];
  const [cy, sy] = [Math.cos(t.yaw), Math.sin(t.yaw)];
  let k = 0;
  for (let i = 0; i < n; i += step) {
    const x = raw[i * 3];
    const y0 = raw[i * 3 + 1];
    const z0 = raw[i * 3 + 2];
    // About x: y' = y cos - z sin, z' = y sin + z cos.
    const y1 = y0 * cu - z0 * su;
    const z1 = y0 * su + z0 * cu;
    const [xs, ys, zs] = [x * t.scale, y1 * t.scale, z1 * t.scale];
    // About y (three.js): x' = x cos + z sin, z' = -x sin + z cos.
    out[k++] = xs * cy + zs * sy + t.x;
    out[k++] = ys + t.y;
    out[k++] = -xs * sy + zs * cy + t.z;
  }
  return out.subarray(0, k);
}

/**
 * The floor's height in scene points: the lowest height band holding a good share of the points (scans have more
 * floor than anything else below the knees). Null when there is no clear floor.
 */
export function floorHeight(points: Float32Array, band = 0.05): number | null {
  const n = points.length / 3;
  if (n < 100) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const y = points[i * 3 + 1];
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  const bins = new Uint32Array(Math.max(1, Math.ceil((hi - lo) / band)) + 1);
  for (let i = 0; i < n; i++) bins[Math.floor((points[i * 3 + 1] - lo) / band)]++;
  const peak = Math.max(...bins);
  // The first band (from the bottom) that holds at least a third of the busiest band: stray points under it are noise.
  for (let i = 0; i < bins.length; i++) if (bins[i] >= peak / 3) return lo + (i + 0.5) * band;
  return null;
}

const BODY = 0.3;

/**
 * Free and blocked cells of the scanned store. A cell is blocked when enough points stand in it between knee and head
 * height (shelves, walls, fridges), then grown by the walker's half-width; outside the scan is blocked too.
 */
export function scanGrid(points: Float32Array, cell = 0.25, minHits = 4): Grid {
  const n = points.length / 3;
  let minA = Infinity;
  let maxA = -Infinity;
  let minB = Infinity;
  let maxB = -Infinity;
  for (let i = 0; i < n; i++) {
    const a = points[i * 3];
    const b = -points[i * 3 + 2];
    if (a < minA) minA = a;
    if (a > maxA) maxA = a;
    if (b < minB) minB = b;
    if (b > maxB) maxB = b;
  }
  if (!Number.isFinite(minA)) return { minA: -10, minB: -10, cell, cols: 1, rows: 1, blocked: new Uint8Array(1) };
  const cols = Math.ceil((maxA - minA) / cell) + 1;
  const rows = Math.ceil((maxB - minB) / cell) + 1;
  const hits = new Uint16Array(cols * rows);
  const floor = new Uint8Array(cols * rows);
  for (let i = 0; i < n; i++) {
    const y = points[i * 3 + 1];
    const c = Math.round((points[i * 3] - minA) / cell);
    const r = Math.round((-points[i * 3 + 2] - minB) / cell);
    if (y > 0.35 && y < 1.8 && hits[r * cols + c] < 65535) hits[r * cols + c]++;
    else if (y >= -0.25 && y <= 0.35) floor[r * cols + c] = 1;
  }
  const solid = new Uint8Array(cols * rows);
  for (let i = 0; i < solid.length; i++) solid[i] = hits[i] >= minHits ? 1 : 0;
  // Grow obstacles by the body's half-width; cells the scan never saw (no floor, no obstacle) stay blocked.
  const grow = Math.ceil(BODY / cell);
  const blocked = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!floor[r * cols + c] && !solid[r * cols + c]) {
        blocked[r * cols + c] = 1;
        continue;
      }
      for (let dr = -grow; dr <= grow && !blocked[r * cols + c]; dr++) {
        for (let dc = -grow; dc <= grow; dc++) {
          const rr = r + dr;
          const cc = c + dc;
          if (rr >= 0 && cc >= 0 && rr < rows && cc < cols && solid[rr * cols + cc]) {
            blocked[r * cols + c] = 1;
            break;
          }
        }
      }
    }
  }
  return { minA, minB, cell, cols, rows, blocked };
}

/** A walking grid with no obstacles, while the scan loads or when it has no points to read. */
export function openGrid(center: AB = { a: 0, b: 0 }, size = 60, cell = 0.5): Grid {
  const cols = Math.ceil(size / cell) + 1;
  return { minA: center.a - size / 2, minB: center.b - size / 2, cell, cols, rows: cols, blocked: new Uint8Array(cols * cols) };
}

/** A stand's turn about the vertical, from the direction its front faces. */
export const turnOf = (face: AB) => Math.atan2(face.a, -face.b);

/**
 * The stands inside the scan: where the PM placed each one (by stand key), the others in a row ahead of the entrance
 * until they are placed. Same stands, promoters and order as the drawn store.
 */
export function scanStands(stands: WalkStand[], spots: { key: string; x: number; z: number; yaw: number }[]): (WalkStand & { placed: boolean })[] {
  let unplaced = 0;
  const waiting = stands.filter((s) => !spots.some((p) => p.key === s.key)).length;
  return stands.map((s) => {
    const spot = spots.find((p) => p.key === s.key);
    if (spot) return { ...s, a: spot.x, b: -spot.z, face: { a: Math.sin(spot.yaw), b: -Math.cos(spot.yaw) }, placed: true };
    const i = unplaced++;
    return { ...s, a: (i - (waiting - 1) / 2) * 4, b: 6, face: { a: 0, b: -1 }, placed: false };
  });
}

/**
 * "The entrance is here": the alignment that puts where the walker stands at the origin, and where they look straight
 * into the store, keeping the scale and the floor.
 */
export function entranceHere(t: ScanTransform, at: AB, yaw: number): ScanTransform {
  // Scene point of the walker (x = a, z = -b); new = Ry(yaw) * (old - P).
  const dx = t.x - at.a;
  const dz = t.z + at.b;
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
  return { ...t, yaw: wrap(t.yaw + yaw), x: dx * c + dz * s, z: -dx * s + dz * c };
}

/**
 * The placement rules inside a scan (placement.ts): a stand stands on free floor with room round it (never in a shelf
 * or a wall the scan saw), away from the other stands, and out of the way in (just ahead of the entrance).
 */
export function scanRoom(grid: Grid, others: (AB & { name: string | null })[]): Room {
  const roomy = (p: AB) => isFree(grid, p) && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => isFree(grid, { a: p.a + Math.cos((k * Math.PI) / 4) * 1.1, b: p.b + Math.sin((k * Math.PI) / 4) * 1.1 }));
  return { fits: roomy, others, gap: STAND_GAP, entrance: { half: 1.5, depth: 3 }, reach: 25, step: 0.5 };
}

/** Where the walk starts in a scan: the alignment puts the entrance at the origin, looking into the store. */
export const SCAN_ENTRANCE: AB = { a: 0, b: 0.6 };

/**
 * A first alignment for a new scan: the up axis that gives the clearest floor (most points in a thin band at the
 * bottom), and the height that puts that floor at 0. Turn and entrance are left to the PM ("The entrance is here").
 */
export function guessAlignment(raw: Float32Array): Pick<ScanTransform, "up" | "y"> | null {
  let best: { up: ScanTransform["up"]; y: number; share: number } | null = null;
  for (const up of ["y", "-y", "z"] as const) {
    const pts = placePoints(raw, { up, yaw: 0, scale: 1, x: 0, y: 0, z: 0 }, 200_000);
    const f = floorHeight(pts);
    if (f === null) continue;
    let near = 0;
    for (let i = 1; i < pts.length; i += 3) if (Math.abs(pts[i] - f) < 0.1) near++;
    const share = near / (pts.length / 3);
    if (!best || share > best.share) best = { up, y: -f, share };
  }
  return best && best.share > 0.08 ? { up: best.up, y: best.y } : null;
}
