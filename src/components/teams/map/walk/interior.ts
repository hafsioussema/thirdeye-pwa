// The inside of a team store at real scale, for the walk-through (README 6.4, store view).
//
// The stands come from the store plan (`floorFrame`: same positions, same `floorSpot`), so the 3D store and the plan
// always agree. Around them, a believable hypermarket is laid out inside the real building outline:
// * double-sided gondolas in rows running into the store (1.3 m deep, 2.7 m aisles), cut every ~14 m by a cross aisle,
//   kept in 2 m blocks only where they fit inside the outline and leave room around every stand (promo zones);
// * fridges along the back wall, checkouts across the front with a clear corridor from the entrance;
// * departments by pairs of rows (fresh produce on market tables, freezers, a telecom corner, bread, drinks...), with a
//   hanging sign over their aisle; a stand named after a department ("Beauty aisle", "Telecom corner") gets that
//   department around it;
// * ceiling light units over the aisles.
// Everything is in plan metres: a across the store (to the right as you walk in), b into it, from the middle of the
// facade (the entrance). No three.js here, so it is unit tested.
import { inside } from "@/lib/teams/outline";
import type { AB, FloorFrame } from "../store-floor";

/** A box on the floor: centre (a, b), `w` across (a), `d` deep (b), `h` high. */
export type Box = { a: number; b: number; w: number; d: number; h: number };
export type Gondola = Box & { dept: Department };
export type WalkStand = FloorFrame["stands"][number] & {
  /** Unit direction the stand's front faces (towards the entrance). */
  face: AB;
};

export type Interior = {
  outline: AB[];
  extent: FloorFrame["extent"];
  /** Ceiling height. */
  height: number;
  gondolas: Gondola[];
  fridges: Box[];
  checkouts: Box[];
  stands: WalkStand[];
  /** Hanging department signs, over an aisle. */
  signs: (AB & { dept: Department })[];
  /** Ceiling light units. */
  lights: AB[];
  /** Where the walk starts: just inside the entrance, looking into the store. */
  entrance: AB;
  /** Where the store's name hangs, in front of whoever walks in (null when the store is too small for it). */
  welcome: AB | null;
};

export const GONDOLA = { depth: 1.3, height: 1.9, aisle: 2.7 } as const;

/** The store's departments, in the order rows get them; names come from the messages (`walk.departments.<key>`). */
export const DEPARTMENTS = ["fresh", "drinks", "bakery", "dairy", "snacks", "household", "beauty", "breakfast", "frozen", "baby", "pets", "telecom"] as const;
export type Department = (typeof DEPARTMENTS)[number];
/** Words in a stand's name that tie it to a department (stand names are typed by PMs, in English or French). */
const KEYWORDS: Record<Department, string[]> = {
  fresh: ["fresh", "fruit", "vegetable", "produce", "frais", "légume", "legume"],
  drinks: ["drink", "beverage", "juice", "water", "boisson", "jus"],
  bakery: ["bakery", "bread", "pastry", "boulangerie", "pain", "pâtisserie"],
  dairy: ["dairy", "milk", "cheese", "yogurt", "yoghurt", "lait", "fromage", "laitier"],
  snacks: ["snack", "chips", "biscuit", "candy", "confiserie"],
  household: ["household", "cleaning", "detergent", "entretien", "ménage", "menage"],
  beauty: ["beauty", "cosmetic", "perfume", "hygiene", "beauté", "beaute", "parfum"],
  breakfast: ["breakfast", "cereal", "coffee", "tea", "café", "cafe", "céréale"],
  frozen: ["frozen", "freezer", "ice cream", "surgelé", "surgele", "glace"],
  baby: ["baby", "bébé", "bebe", "infant"],
  pets: ["pet", "animal", "animaux"],
  telecom: ["telecom", "phone", "mobile", "smartphone", "téléphon", "telephon"],
};
/** The department a stand's name points to, or null. */
export function departmentOf(place: string | null): Department | null {
  const p = (place ?? "").toLowerCase();
  return (Object.keys(KEYWORDS) as Department[]).find((d) => KEYWORDS[d].some((k) => p.includes(k))) ?? null;
}
/** Room kept free around a stand (counter, promoter, people stopping by). */
export const STAND_CLEAR = 2.4;
/** The stand counter: across and deep, centred on the stand. */
export const COUNTER = { w: 1.6, d: 0.8, h: 1.0 } as const;
/** A stand in 3D (counter, banner, promoter) needs this much room from the next one. */
export const STAND_GAP = 3.6;

const BLOCK = 2;
const SEGMENT = 14;
const CROSS = 3;
const WALL = 2.6;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function buildInterior(frame: FloorFrame): Interior {
  const { outline, extent } = frame;
  const { minA, maxA, minB, maxB } = extent;
  const W = maxA - minA;
  const D = maxB - minB;
  const ring = outline.map((p) => [p.a, p.b] as [number, number]);
  const isIn = (a: number, b: number) => inside(ring, [a, b]);
  /** The whole box, plus `pad` metres around it, is inside the building. */
  const fits = (x: Box, pad = 0.6) => {
    const hw = x.w / 2 + pad;
    const hd = x.d / 2 + pad;
    return [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].every(([i, j]) => isIn(x.a + i * hw, x.b + j * hd));
  };
  // In a small store the plan's stands can be closer than a 3D stand needs: push the ones placed from their name
  // apart (a stand the PM placed stays exactly where it is), never out of the building.
  const spots = frame.stands.map((s) => ({ a: s.a, b: s.b, fixed: s.spot !== null }));
  for (let round = 0; round < 12; round++) {
    let moved = false;
    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        const p = spots[i];
        const q = spots[j];
        const d = Math.hypot(q.a - p.a, q.b - p.b);
        // Two stands the PM placed stay put, unless they stand on each other (placed before the placement rules).
        const both = p.fixed && q.fixed;
        if (d >= STAND_GAP || (both && d >= STAND_GAP / 2)) continue;
        const [ua, ub] = d > 1e-6 ? [(q.a - p.a) / d, (q.b - p.b) / d] : [1, 0];
        const push = STAND_GAP - d;
        const share = both || (!p.fixed && !q.fixed) ? 0.5 : 1;
        for (const [x, sign] of [[p, -1], [q, 1]] as const) {
          if (x.fixed && !both) continue;
          const na = x.a + sign * ua * push * share;
          const nb = x.b + sign * ub * push * share;
          if (isIn(na, nb)) {
            x.a = na;
            x.b = nb;
            moved = true;
          }
        }
      }
    }
    if (!moved) break;
  }
  const stands: WalkStand[] = frame.stands.map((s, i) => {
    const { a, b } = spots[i];
    const len = Math.hypot(a, b);
    return { ...s, a, b, face: len > 1 ? { a: -a / len, b: -b / len } : { a: 0, b: -1 } };
  });
  /** Far enough from every stand. */
  const clear = (x: Box, room = STAND_CLEAR) =>
    stands.every((s) => Math.abs(s.a - x.a) > x.w / 2 + room || Math.abs(s.b - x.b) > x.d / 2 + room);

  const front = clamp(D * 0.18, 5, 14);
  const back = D > 25 ? 4.6 : 2.4;
  const b0 = minB + front;
  const b1 = maxB - back;

  // Gondola rows, centred across the store.
  const pitch = GONDOLA.depth + GONDOLA.aisle;
  const count = Math.max(0, Math.floor((W - 2 * WALL - GONDOLA.depth) / pitch) + 1);
  const firstA = (minA + maxA) / 2 - ((count - 1) * pitch) / 2;
  const rows = Array.from({ length: count }, (_, i) => firstA + i * pitch);

  // Departments by pairs of rows; a stand named after a department pulls it to the pair of rows next to it.
  const pairs = Math.ceil(rows.length / 2);
  const deptOfPair: Department[] = Array.from({ length: pairs }, (_, i) => DEPARTMENTS[i % DEPARTMENTS.length]);
  for (const st of stands) {
    const d = departmentOf(st.place);
    if (!d || !pairs) continue;
    const near = rows.reduce((best, a, i) => (Math.abs(a - st.a) < Math.abs(rows[best] - st.a) ? i : best), 0);
    const pair = Math.floor(near / 2);
    const had = deptOfPair.indexOf(d);
    if (had >= 0) deptOfPair[had] = deptOfPair[pair]; // swap, so a department stays in one place
    deptOfPair[pair] = d;
  }

  const gondolas: Gondola[] = [];
  const signs: Interior["signs"] = [];
  if (b1 - b0 >= BLOCK * 2) {
    const pieces = Math.max(1, Math.round((b1 - b0 + CROSS) / (SEGMENT + CROSS)));
    const len = (b1 - b0 - CROSS * (pieces - 1)) / pieces;
    rows.forEach((a, row) => {
      const dept = deptOfPair[Math.floor(row / 2)];
      for (let p = 0; p < pieces; p++) {
        const start = b0 + p * (len + CROSS);
        // 2 m blocks: runs of blocks that fit and leave the stands free become one gondola each.
        const blocks = Math.max(1, Math.floor(len / BLOCK));
        const size = len / blocks;
        let run: number[] = [];
        const flush = () => {
          if (run.length) {
            const from = start + run[0] * size;
            const to = start + (run.at(-1)! + 1) * size;
            gondolas.push({ a, b: (from + to) / 2, w: GONDOLA.depth, d: to - from, h: GONDOLA.height, dept });
          }
          run = [];
        };
        for (let k = 0; k < blocks; k++) {
          const box = { a, b: start + (k + 0.5) * size, w: GONDOLA.depth, d: size, h: GONDOLA.height };
          if (fits(box) && clear(box)) run.push(k);
          else flush();
        }
        flush();
      }
      // A department sign over the aisle to the right of every other row, near the front of the aisles.
      const aisleA = a + pitch / 2;
      if (row % 2 === 0 && row < rows.length - 1 && isIn(aisleA, b0 + 2)) signs.push({ a: aisleA, b: b0 + 2, dept });
    });
  }

  // Fridges along the back wall.
  const fridges: Box[] = [];
  if (back >= 4) {
    const fb = maxB - 0.3 - 0.45;
    for (let a = minA + 1.5; a + 1.25 <= maxA - 1.5; a += 1.3) {
      const box = { a: a + 0.625, b: fb, w: 1.25, d: 0.9, h: 2.1 };
      if (fits(box, 0.2) && clear(box, 1.5)) fridges.push(box);
    }
  }

  // Checkouts across the front, leaving a corridor in front of the entrance.
  const checkouts: Box[] = [];
  if (front >= 6) {
    const cb = minB + front * 0.45;
    for (let a = 4; a <= W / 2; a += 2.8) {
      for (const side of [-1, 1]) {
        const box = { a: side * a, b: cb, w: 0.9, d: 2.2, h: 0.95 };
        if (fits(box) && clear(box, 1.8)) checkouts.push(box);
      }
    }
  }

  // Ceiling lights: units every 3 m over each aisle and along the perimeter aisle.
  const lights: AB[] = [];
  const lightRows = rows.length ? [rows[0] - pitch / 2, ...rows.map((a) => a + pitch / 2)] : [(minA + maxA) / 2];
  for (const a of lightRows) {
    for (let b = minB + 2; b <= maxB - 2; b += 3) if (isIn(a, b) && isIn(a, b + 1.5)) lights.push({ a, b });
  }

  const height = clamp(4.2 + Math.min(W, D) * 0.01, 4.5, 6);
  // The welcome banner: over the front zone, ahead of the entrance, where it fits and no stand stands under it.
  const wb = Math.min(b0 - 1.5, 9);
  const welcome = wb > 3.5 && isIn(-2.8, wb) && isIn(2.8, wb) && stands.every((s) => Math.hypot(s.a, s.b - wb) > 2.5) ? { a: 0, b: wb } : null;
  return { outline, extent, height, gondolas, fridges, checkouts, stands, signs, lights, entrance: { a: 0, b: 1.6 }, welcome };
}
