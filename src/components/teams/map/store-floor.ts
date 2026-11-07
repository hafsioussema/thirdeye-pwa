// The store plan: the inside of a team store, drawn in its real building on the Team map (README 6.4, store view).
//
// The stands are the places of the current assignments and the stands added from a template (catalog stores): a
// promoter whose place has a template stand's name stands on it.
// A stand the PM placed on the plan (S4-7) stands at its `floorSpot`. The others are placed from their name:
// * "Entrance", "Front stand", a stand without a name: just inside the entrance, beside the way in (kept free);
// * "Aisle 7": at the head of the 7th aisle (counted from the left as you walk in); in a store with fewer aisles the
//   count goes round again, at the far end of the aisles;
// * "... corner": a back corner; "Checkout", "Till": the front, to the right of the entrance;
// * anything else ("Fresh food aisle", "Beauty aisle"): spread along the back wall, in alphabetical order.
// The shelves are rows running from the front zone to the back, kept only where they fit inside the real outline.
// It is a schematic plan: in a big building (a whole mall outline) shelves and stands grow so they stay readable.
//
// Geometry is in local metres around the pin, along the facade (a, to the right as you walk in) and into the store (b).
import { inside } from "@/lib/teams/outline";
import { type MapStore, standKey } from "@/lib/teams/map";
import type { StandConfig } from "@/lib/stores/schemas";
import type { FloorSpot, TeamMember } from "@/lib/teams/schemas";
import { freeSpot, insideWithRoom, type Problem, type Room } from "./placement";
import { type Floor, frame, storeShape, type Vec } from "./store-kit";

export type StandPart = "floor" | "wall" | "shelf" | "stand" | "empty";

export type Stand = {
  /** Same place, any spelling ("Aisle 7", "aisle 7 "): one stand. "" for promoters with no place given. */
  key: string;
  /** Its name: the template stand's name, or the place as the assignments spell it. */
  place: string | null;
  /** An assignment on this stand, to place the stand through (`PATCH /api/teams/assignments/:id/spot`); "" for a template stand nobody works on. */
  id: string;
  /** Where the PM placed it on the plan; null: placed from its name. A template stand keeps its own spot. */
  spot: FloorSpot | null;
  /** Made from a template (name, tagline, colours, logo), placed through `PATCH /api/stores/:id/stands/:standId`. */
  config: StandConfig | null;
  /** Where its avatars stand, [lng, lat]. */
  at: [number, number];
  /** Who works on it on the chosen day. */
  members: TeamMember[];
};

export type StorePlan = {
  stands: Stand[];
  /** Extruded boxes for the store layer (`part`, `base`, `height`, `stand`, `selected` properties). */
  features: GeoJSON.Feature[];
  /** The building outline, [lng, lat], closed: what the camera frames. */
  outline: [number, number][];
};

export { standKey };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const dot = (p: Vec, q: Vec) => p.x * q.x + p.y * q.y;
const sub = (p: Vec, q: Vec): Vec => ({ x: p.x - q.x, y: p.y - q.y });

/** Stands of the store: its template stands and every place of its current assignments, with the promoters of the day on each. */
export function standsOf(store: Pick<MapStore, "places" | "members" | "catalog">): Omit<Stand, "at">[] {
  const byKey = new Map<string, Omit<Stand, "at">>();
  for (const c of store.catalog?.stands ?? []) byKey.set(c.key, { key: c.key, place: c.name, id: "", spot: c.spot, config: c, members: [] });
  const add = (place: string | null, id: string, spot: FloorSpot | null) => {
    const key = standKey(place);
    const stand = byKey.get(key) ?? { key, place: place?.trim() || null, id, spot: null, config: null, members: [] };
    stand.id ||= id;
    if (!stand.config) stand.spot ??= spot;
    byKey.set(key, stand);
    return stand;
  };
  for (const p of store.places) add(p.place, p.id, p.spot);
  for (const m of store.members) add(m.place, m.id, m.floorSpot).members.push(m);
  // A place nobody uses that day is still a stand; "no place given" only while someone stands there.
  return [...byKey.values()]
    .filter((s) => s.key || s.members.length)
    .sort((a, b) => (a.place ?? "").localeCompare(b.place ?? "", "en", { numeric: true }));
}

type Box = { part: StandPart; c: Vec; w: number; d: number; height: number; stand?: string };

/**
 * The plan's frame: the building's extent across (a, to the right as you walk in) and into the store (b), measured
 * from the middle of the facade. A `floorSpot` is a point of this box, 0 to 1 on each side.
 */
function planFrame(floor: Floor) {
  const { ring, door, right, inward } = floor;
  const rel = ring.map((p) => ({ a: dot(sub(p, door), right), b: dot(sub(p, door), inward) }));
  const minA = Math.min(...rel.map((r) => r.a));
  const maxA = Math.max(...rel.map((r) => r.a));
  const minB = Math.min(...rel.map((r) => r.b));
  const maxB = Math.max(...rel.map((r) => r.b));
  const tuple = ring.map((p) => [p.x, p.y] as [number, number]);
  return {
    minA, maxA, minB, maxB, W: maxA - minA, D: maxB - minB,
    at: (a: number, b: number): Vec => ({ x: door.x + right.x * a + inward.x * b, y: door.y + right.y * a + inward.y * b }),
    toAB: (p: Vec) => ({ a: dot(sub(p, door), right), b: dot(sub(p, door), inward) }),
    isIn: (p: Vec) => inside(tuple, [p.x, p.y]),
  };
}

/** The `floorSpot` of a point of the map ([lng, lat]), or null when it is outside the store's building. */
export function spotAt(store: Pick<MapStore, "key" | "lat" | "lng" | "footprint">, lngLat: [number, number]): FloorSpot | null {
  const f = planFrame(storeShape(store).floor);
  const p = frame(store).toLocal(lngLat);
  if (!f.isIn(p)) return null;
  const { a, b } = f.toAB(p);
  const round = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
  return { x: round((a - f.minA) / f.W), y: round((b - f.minB) / f.D) };
}

/** Room a stand needs from walls, from another stand, and in front of the door, on the plan of `floor`. */
function standRoom(f: ReturnType<typeof planFrame>, size: number, ring: Vec[]) {
  return {
    wall: Math.max(2, size * 0.6),
    gap: Math.max(3.6, size * 1.2),
    entrance: { half: Math.max(1.8, size * 0.5), depth: clamp(f.D * 0.12, 3.5, 10) },
    outline: ring.map(f.toAB),
  };
}

/**
 * The placement rules of this store's plan (placement.ts): inside the building with room round the stand, away from
 * the other stands (all but `key`, where the plan shows them now) and out of the way of the entrance.
 */
export function planRoom(store: MapStore, key: string | null): Room {
  const { floor } = storeShape(store);
  const f = planFrame(floor);
  const groups = standsOf(store);
  const { spots, size } = layout(floor, groups);
  const r = standRoom(f, size, floor.ring);
  return {
    fits: insideWithRoom(r.outline, r.wall),
    others: groups.filter((g) => g.key !== key).map((g) => ({ ...f.toAB(spots.get(g.key)!), name: g.place })),
    gap: r.gap,
    entrance: r.entrance,
    reach: Math.max(f.W, f.D),
    step: Math.max(0.5, r.gap / 4),
  };
}

/** Where a `floorSpot` is on the map, [lng, lat]. */
export function lngLatOfSpot(store: Pick<MapStore, "key" | "lat" | "lng" | "footprint">, spot: FloorSpot): [number, number] {
  const f = planFrame(storeShape(store).floor);
  return frame(store).toLngLat(f.at(f.minA + spot.x * f.W, f.minB + spot.y * f.D));
}

/** A plan point (metres) as a `floorSpot` (0 to 1). */
export function spotOfAB(store: Pick<MapStore, "key" | "lat" | "lng" | "footprint">, p: AB): FloorSpot {
  const f = planFrame(storeShape(store).floor);
  const round = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
  return { x: round((p.a - f.minA) / f.W), y: round((p.b - f.minB) / f.D) };
}

/**
 * Where stand `key` goes when the PM aims at a point of the map ([lng, lat]): there if a stand can stand there,
 * otherwise the nearest free spot, with what was wrong. Null when the store has no free spot near.
 */
export function placementAt(store: MapStore, key: string | null, lngLat: [number, number]): { spot: FloorSpot; problem: Problem | null } | null {
  const f = planFrame(storeShape(store).floor);
  const p = f.toAB(frame(store).toLocal(lngLat));
  const found = freeSpot(planRoom(store, key), p);
  return found && { spot: spotOfAB(store, found.at), problem: found.problem };
}

/** Shelves and stand spots for a floor, in local metres. Exported for the tests. */
export function layout(floor: Floor, keys: { key: string; place: string | null; spot?: FloorSpot | null }[]) {
  const f = planFrame(floor);
  const { minA, maxA, minB, maxB, W, D, at, isIn, toAB } = f;
  const centre = at((minA + maxA) / 2, (minB + maxB) / 2);

  const margin = clamp(Math.min(W, D) * 0.06, 1, 4);
  const front = clamp(D * 0.2, 3, 12);
  const back = clamp(D * 0.12, 2, 8);
  const pitch = clamp(W / 10, 3.6, 24);
  const shelfWidth = clamp(pitch * 0.35, 1.1, 8);
  const shelfHeight = clamp(Math.min(W, D) * 0.015, 1.6, 4);
  const count = clamp(Math.floor((W - 2 * margin) / pitch), 0, 16);
  const first = (minA + maxA) / 2 - ((count - 1) * pitch) / 2;
  const rows = Array.from({ length: count }, (_, i) => first + i * pitch);
  const b0 = minB + margin + front;
  const b1 = maxB - margin - back;

  const aisles = rows.slice(1).map((a, i) => (rows[i] + a) / 2);

  // Stand spots.
  const size = clamp(Math.min(W, D) * 0.1, 2.2, 14);
  const frontB = minB + margin + front * 0.45;
  const backB = maxB - margin - back / 2;
  const headB = b1 - b0 >= 3 ? b0 + Math.min(4, (b1 - b0) * 0.25) : frontB;
  const others = keys.filter((k) => !k.spot && kind(k.place) === "other");
  let corners = 0;
  let entrances = 0;
  const spots = new Map<string, Vec>();
  // Stands the PM placed stay exactly there; the others are placed around them.
  const taken = keys.filter((k) => k.spot).map((k) => ({ a: minA + k.spot!.x * W, b: minB + k.spot!.y * D }));
  for (const k of keys) if (k.spot) spots.set(k.key, at(minA + k.spot.x * W, minB + k.spot.y * D));
  for (const k of keys.filter((x) => !x.spot)) {
    const what = kind(k.place);
    let a: number;
    let b: number;
    if (what === "aisle" && aisles.length) {
      const n = Math.max(1, Number(/\d+/.exec(k.place!)![0])) - 1;
      a = aisles[n % aisles.length];
      b = n < aisles.length ? headB : Math.max(headB, b1 - size);
    } else if (what === "corner") {
      const leftSide = corners++ % 2 === 1;
      a = leftSide ? minA + margin + size : maxA - margin - size;
      b = backB;
    } else if (what === "checkout") {
      a = Math.min(maxA - margin - size, W * 0.25);
      b = frontB;
    } else if (what === "other") {
      a = minA + (W * (others.indexOf(k) + 1)) / (others.length + 1);
      b = backB;
    } else {
      // Entrance, front, aisle in a store too small for aisles, no place: beside the way in, never in it.
      a = (entrances++ % 2 === 0 ? 1 : -1) * (Math.max(1.8, size * 0.5) + size * 0.6);
      b = frontB;
    }
    // Two stands never on top of each other: try further along the aisle, then to the sides.
    const gap = Math.max(size * 1.8, 3);
    const free = (x: number, y: number) => !taken.some((t) => Math.abs(t.a - x) < gap && Math.abs(t.b - y) < gap);
    const steps = [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0], [0, 2], [0, -2], [2, 0], [-2, 0], [1, 1], [-1, 1]];
    const step = steps.find(([i, j]) => free(a + i * gap, b + j * gap)) ?? [0, 0];
    a += step[0] * gap;
    b += step[1] * gap;
    // Then the placement rules (placement.ts), as for a stand the PM places: never against a wall, on another stand or
    // in the way in; moved to the nearest free spot if needed.
    const rule = standRoom(f, size, floor.ring);
    const ok = freeSpot({ fits: insideWithRoom(rule.outline, rule.wall), others: taken.map((t) => ({ ...t, name: null })), gap: rule.gap, entrance: rule.entrance, reach: Math.max(W, D), step: Math.max(0.5, rule.gap / 4) }, { a, b });
    if (ok) ({ a, b } = ok.at);
    taken.push({ a, b });
    let p = at(a, b);
    // An irregular outline may leave the spot outside: walk it towards the middle of the store.
    for (let i = 1; i <= 10 && !isIn(p); i++) p = { x: p.x + (centre.x - p.x) * 0.15 * i, y: p.y + (centre.y - p.y) * 0.15 * i };
    spots.set(k.key, isIn(p) ? p : centre);
  }
  // Shelves: each row cut every ~18 m by a cross aisle, kept where the whole block is inside the building, and in
  // ~4 m blocks so they make room around every stand (as in the 3D store: a stand never stands inside a shelf).
  const shelves: Box[] = [];
  const standAB = [...spots.values()].map(toAB);
  const clear = (a: number, b: number, len: number) => standAB.every((t) => Math.abs(t.a - a) > shelfWidth / 2 + size * 0.75 || Math.abs(t.b - b) > len / 2 + size * 0.6);
  if (count >= 2 && b1 - b0 >= 3) {
    const pieces = Math.ceil((b1 - b0) / clamp(D / 3, 18, 60));
    const gap = pieces > 1 ? clamp(pitch * 0.6, 2.4, 10) : 0;
    const len = (b1 - b0 - gap * (pieces - 1)) / pieces;
    for (const a of rows) {
      for (let k = 0; k < pieces; k++) {
        const start = b0 + k * (len + gap);
        const blocks = Math.max(1, Math.round(len / clamp(pitch, 4, 12)));
        const bl = len / blocks;
        let run: number[] = [];
        const flush = () => {
          if (run.length) {
            const from = start + run[0] * bl;
            const to = start + (run.at(-1)! + 1) * bl;
            const b = (from + to) / 2;
            const d = to - from;
            const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => at(a + (i * shelfWidth) / 2, b + (j * d) / 2));
            if (corners.every(isIn)) shelves.push({ part: "shelf", c: at(a, b), w: shelfWidth, d, height: shelfHeight });
          }
          run = [];
        };
        for (let j = 0; j < blocks; j++) {
          if (clear(a, start + (j + 0.5) * bl, bl)) run.push(j);
          else flush();
        }
        flush();
      }
    }
  }
  return { shelves, spots, size, height: shelfHeight };
}

function kind(place: string | null): "entrance" | "aisle" | "corner" | "checkout" | "other" {
  const p = (place ?? "").toLowerCase();
  if (!p || /entr|front|door|welcome/.test(p)) return "entrance";
  if (/\baisle\s*\d+|\ballée\s*\d+|\brayon\s*\d+/.test(p)) return "aisle";
  if (/corner|coin/.test(p)) return "corner";
  if (/check ?out|till|cash|caisse/.test(p)) return "checkout";
  return "other";
}

/** A thin wall band all around: the outline, and the same outline moved `t` metres towards its middle. */
function wallRings(ring: Vec[], t: number): Vec[][] {
  const c = { x: ring.reduce((n, p) => n + p.x, 0) / ring.length, y: ring.reduce((n, p) => n + p.y, 0) / ring.length };
  const inner = ring.map((p) => {
    const d = Math.hypot(p.x - c.x, p.y - c.y) || 1;
    return { x: p.x + ((c.x - p.x) * Math.min(t, d * 0.5)) / d, y: p.y + ((c.y - p.y) * Math.min(t, d * 0.5)) / d };
  });
  return [ring, [...inner].reverse()];
}

/** The inside of `store`: floor, low walls, shelves and a coral block for each stand (`selected` one darker; a model stand in its brand's colour). */
export function storePlan(store: MapStore, selected: string | null): StorePlan {
  const { floor } = storeShape(store);
  const { toLngLat } = frame(store);
  const groups = standsOf(store);
  const { shelves, spots, size, height } = layout(floor, groups);
  const along = floor.right;
  const close = (r: Vec[]) => {
    const out = r.map(toLngLat);
    out.push(out[0]);
    return out;
  };
  const box = (b: Box) => {
    const n = floor.inward;
    return close([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({
      x: b.c.x + (along.x * i * b.w) / 2 + (n.x * j * b.d) / 2,
      y: b.c.y + (along.y * i * b.w) / 2 + (n.y * j * b.d) / 2,
    })));
  };
  const feature = (part: StandPart, rings: [number, number][][], base: number, height: number, stand = "", colour = ""): GeoJSON.Feature => ({
    type: "Feature",
    properties: { key: store.key, part, base, height, stand, colour, selected: stand && stand === selected ? 1 : 0 },
    geometry: { type: "Polygon", coordinates: rings },
  });

  const stands = groups.map((g) => ({ ...g, at: toLngLat(spots.get(g.key)!) }));
  const outline = close(floor.ring);
  return {
    stands,
    outline,
    features: [
      feature("floor", [outline], 0, 0.1),
      feature("wall", wallRings(floor.ring, clamp(size * 0.08, 0.5, 1.5)).map(close), 0, height * 1.5),
      ...shelves.map((s) => feature("shelf", [box(s)], 0, s.height)),
      ...groups.map((g) => {
        const c = spots.get(g.key)!;
        // A stand made from a model is drawn in its brand's main colour.
        const colour = g.config?.primary ?? "";
        return g.members.length
          ? feature("stand", [box({ part: "stand", c, w: size, d: size * 0.7, height })], 0, height * 0.75, g.key, colour)
          : feature("empty", [box({ part: "empty", c, w: size, d: size * 0.7, height })], 0, 0.3, g.key, colour);
      }),
    ],
  };
}

/** A point of the plan's frame: metres across the store (a, to the right as you walk in) and into it (b). */
export type AB = { a: number; b: number };

/**
 * The store in its own frame, for the walk-through (`walk/`): the building outline, its extent, and each stand where
 * the plan puts it, so the 3D store and the plan always agree.
 */
export function floorFrame(store: MapStore) {
  const { floor } = storeShape(store);
  const f = planFrame(floor);
  const groups = standsOf(store);
  const { spots } = layout(floor, groups);
  return {
    outline: floor.ring.map(f.toAB),
    extent: { minA: f.minA, maxA: f.maxA, minB: f.minB, maxB: f.maxB },
    stands: groups.map((g) => ({ ...g, ...f.toAB(spots.get(g.key)!) })),
  };
}

export type FloorFrame = ReturnType<typeof floorFrame>;

/**
 * The plan seen from the entrance, flat, for the promoter's phone (no map, no 3D): the building outline, the shelves,
 * every stand (`mine` marked) and the way in, in metres across the store (a) and into it (b); the door is at (0, 0).
 * The same layout as the PM's plan and the walk-through, so all three agree on where a stand is.
 */
export function flatPlan(store: MapStore, mine: string | null) {
  const { floor } = storeShape(store);
  const f = planFrame(floor);
  const groups = standsOf(store);
  const { shelves, spots, size } = layout(floor, groups);
  return {
    outline: floor.ring.map(f.toAB),
    extent: { minA: f.minA, maxA: f.maxA, minB: f.minB, maxB: f.maxB },
    shelves: shelves.map((s) => ({ ...f.toAB(s.c), w: s.w, d: s.d })),
    size,
    stands: groups.map((g) => ({ key: g.key, place: g.place, mine: g.key === mine, people: g.members.length, ...f.toAB(spots.get(g.key)!) })),
  };
}

export type FlatPlan = ReturnType<typeof flatPlan>;
