import type { LayoutObject, StoreLayout } from './schema';

export function corners(o: LayoutObject) {
  const c = Math.cos(o.rotation), s = Math.sin(o.rotation);
  const points = o.polygon ?? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => ({ x: x * o.width / 2, z: z * o.depth / 2 }));
  return points.map(({ x, z }) => ({
    x: o.x + x * c + z * s,
    z: o.z - x * s + z * c,
  }));
}
/** Radius of a circle around the object centre that contains every corner. */
function reach(o: LayoutObject) {
  return o.polygon ? Math.max(...o.polygon.map(p => Math.hypot(p.x, p.z))) : Math.hypot(o.width, o.depth) / 2;
}
export function overlaps(a: LayoutObject, b: LayoutObject, clearance = 0): boolean {
  // Exact SAT test below; objects whose bounding circles are apart can never overlap.
  if (Math.hypot(a.x - b.x, a.z - b.z) > reach(a) + reach(b) + clearance * Math.SQRT2 + 1e-9) return false;
  const ca = corners({ ...a, width: a.width + clearance * 2, depth: a.depth + clearance * 2 });
  const cb = corners(b);
  for (const angle of [a.rotation, a.rotation + Math.PI / 2, b.rotation, b.rotation + Math.PI / 2]) {
    const axis = { x: Math.cos(angle), z: -Math.sin(angle) };
    const pa = ca.map(p => p.x * axis.x + p.z * axis.z);
    const pb = cb.map(p => p.x * axis.x + p.z * axis.z);
    if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
  }
  return true;
}
export function layoutWarnings(layout: StoreLayout): string[] {
  const warnings: string[] = [];
  for (const o of layout.objects) {
    if (corners(o).some(p => Math.abs(p.x) > layout.width / 2 + 0.01 || Math.abs(p.z) > layout.depth / 2 + 0.01)) warnings.push(`bounds:${o.id}`);
    if (o.polygon && !validPolygon(o.polygon)) warnings.push(`polygon:${o.id}`);
    if (o.provenance === 'detected') warnings.push(`unconfirmed:${o.id}`);
    if (o.type !== 'stand') continue;
    for (const other of layout.objects) {
      if (other.id === o.id || other.type === 'zone') continue;
      if (overlaps(o, other, ['entrance', 'aisle'].includes(other.type) ? 0.5 : 0)) warnings.push(`collision:${o.id}:${other.id}`);
    }
  }
  return [...new Set(warnings)];
}
export function publicLayout(layout: StoreLayout): StoreLayout {
  const { blueprint: _blueprint, ...rest } = layout;
  void _blueprint;
  return { ...rest, objects: rest.objects.filter(o => o.visibility === 'company' && o.visible && o.type !== 'restricted') };
}
export function placementSignature(layout: StoreLayout, spaceId: string): string {
  const o = layout.objects.find(o => o.linkedSpaceId === spaceId);
  return JSON.stringify(o ? [layout.width, layout.depth, layout.elevation, o.x, o.z, o.width, o.depth, o.rotation, o.visibility, o.visible] : null);
}
export interface History<T> { past: T[]; present: T; future: T[] }
export function editHistory<T>(h: History<T>, value: T): History<T> { return { past: [...h.past.slice(-49), h.present], present: value, future: [] }; }
export function undo<T>(h: History<T>): History<T> { return h.past.length ? { past: h.past.slice(0, -1), present: h.past.at(-1)!, future: [h.present, ...h.future] } : h; }
export function redo<T>(h: History<T>): History<T> { return h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h; }
export function calibrateDistance(pixelDistance: number, realDistance: number) {
  if (!Number.isFinite(pixelDistance) || !Number.isFinite(realDistance) || pixelDistance <= 0 || realDistance <= 0) throw new Error('Invalid scale');
  return realDistance / pixelDistance;
}

export function toFloorPlan(layout: StoreLayout): import('@/lib/spaces/floor-plan').FloorPlan {
  return { version: 1, widthM: layout.width, depthM: layout.depth, heightM: layout.height, walls: [], columns: [], benches: [], plants: [], shops: [], entrances: [], zones: [] };
}

export function validPolygon(points: Array<{ x: number; z: number }>): boolean {
  const cross = (a: typeof points[number], b: typeof points[number], c: typeof points[number]) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if (Math.hypot(b.x - a.x, b.z - a.z) < 0.001) return false;
    area += a.x * b.z - b.x * a.z;
    for (let j = i + 2; j < points.length; j++) {
      if ((j + 1) % points.length === i) continue;
      const c = points[j], d = points[(j + 1) % points.length];
      if (Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) <= Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) && Math.max(Math.min(a.z, b.z), Math.min(c.z, d.z)) <= Math.min(Math.max(a.z, b.z), Math.max(c.z, d.z)) && cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0) return false;
    }
  }
  return Math.abs(area) >= 0.02;
}

export function alignToWall(object: LayoutObject, wall: LayoutObject): LayoutObject {
  const c = Math.cos(wall.rotation), s = Math.sin(wall.rotation);
  const dx = object.x - wall.x, dz = object.z - wall.z;
  const along = Math.max(-wall.width / 2, Math.min(wall.width / 2, dx * c - dz * s));
  const normal = (Math.sign(dx * s + dz * c) || 1) * (wall.depth / 2 + object.depth / 2 + 0.05);
  return { ...object, rotation: wall.rotation, x: wall.x + along * c + normal * s, z: wall.z - along * s + normal * c };
}

/** Split a wall into solid sections and lintels, leaving aligned entrances open. */
export function wallSegments(wall: LayoutObject, objects: LayoutObject[]) {
  const cuts = objects.filter(o => o.type === 'entrance' && o.visible).flatMap(door => {
    const dx = door.x - wall.x, dz = door.z - wall.z;
    const along = dx * Math.cos(wall.rotation) - dz * Math.sin(wall.rotation);
    const across = dx * Math.sin(wall.rotation) + dz * Math.cos(wall.rotation);
    if (Math.abs(across) > (door.depth + wall.depth) / 2 || Math.abs(Math.cos(door.rotation - wall.rotation)) < 0.99) return [];
    const from = Math.max(-wall.width / 2, along - door.width / 2), to = Math.min(wall.width / 2, along + door.width / 2);
    return to > from ? [{ from, to, height: Math.min(door.height, wall.height) }] : [];
  }).sort((a, b) => a.from - b.from);
  const boundaries = [...new Set([-wall.width / 2, wall.width / 2, ...cuts.flatMap(c => [c.from, c.to])])].sort((a, b) => a - b);
  return boundaries.slice(0, -1).flatMap((from, i) => {
    const to = boundaries[i + 1], x = (from + to) / 2;
    const opening = Math.max(0, ...cuts.filter(c => c.from <= x && c.to >= x).map(c => c.height));
    const height = wall.height - opening;
    return height > 0.001 ? [{ x, width: to - from, height, y: opening + height / 2 }] : [];
  });
}

/** Brings an angle in radians back to (-π, π] so turning never drifts out of the schema's range. */
export function normalizeRotation(rad: number) {
  const turn = Math.PI * 2;
  const r = ((rad % turn) + turn) % turn;
  return r > Math.PI ? r - turn : r;
}
/** Angle shown to the user: degrees, counter-clockwise on the plan, in (-180, 180], to 0.1°. */
export function rotationDegrees(rad: number) {
  const deg = Math.round(normalizeRotation(rad) * 1800 / Math.PI) / 10;
  return deg === -180 ? 180 : deg === 0 ? 0 : deg;
}
export function fromDegrees(deg: number) {
  return normalizeRotation(deg * Math.PI / 180);
}
/**
 * Rotation that points an object's rotation handle (drawn above its centre, along local -z) at the pointer.
 * Snaps to `snapDeg` degrees unless it is 0.
 */
export function rotationToward(center: { x: number; z: number }, pointer: { x: number; z: number }, snapDeg = 15) {
  const dx = pointer.x - center.x, dz = pointer.z - center.z;
  if (!dx && !dz) return null;
  const rad = normalizeRotation(-Math.atan2(dx, -dz));
  return snapDeg ? fromDegrees(Math.round(rotationDegrees(rad) / snapDeg) * snapDeg) : rad;
}
