// Where a stand may stand: the same rules on the store plan, in the drawn 3D store and in a 3D scan, so a stand never
// ends up outside the store, against a wall, inside a shelf of a scan, on top of another stand or in the way of the
// entrance. A spot that breaks a rule is moved to the nearest one that does not ("snapping"), and the reason is told.
// Plan metres: a across the store (to the right as you walk in), b into it, from the middle of the facade. No React,
// no three.js, so it is unit tested.

export type AB = { a: number; b: number };

export type Room = {
  /** The stand's footprint (with room to walk round it) fits here: inside the store, clear of walls and fixed obstacles. */
  fits: (p: AB) => boolean;
  /** The other stands, by name: a stand keeps `gap` metres from each. */
  others: (AB & { name: string | null })[];
  gap: number;
  /** Kept free for walking in: |a| < half, b < depth (the door is at a = 0, b = 0). */
  entrance: { half: number; depth: number };
  /** How far to look for a free spot, and how finely. */
  reach: number;
  step: number;
};

export type Problem = { reason: "outside" | "entrance" | "stand"; near: string | null };

/** A spot found by `freeSpot` sits right on a limit: this much is forgiven when it is checked again (map round trips). */
const SLACK = 0.15;

/** What is wrong with a spot, or null when a stand can stand there (`slack` metres forgiven on the distances). */
export function problemAt(room: Room, p: AB, slack = 0): Problem | null {
  if (!room.fits(p)) return { reason: "outside", near: null };
  if (Math.abs(p.a) < room.entrance.half - slack && p.b < room.entrance.depth - slack) return { reason: "entrance", near: null };
  let near: (AB & { name: string | null }) | null = null;
  let best = room.gap - slack;
  for (const o of room.others) {
    const d = Math.hypot(o.a - p.a, o.b - p.b);
    if (d < best) {
      best = d;
      near = o;
    }
  }
  return near ? { reason: "stand", near: near.name } : null;
}

/**
 * The spot for a stand wanted at `p`: `p` itself when it is fine, otherwise the nearest fine spot (rings of growing
 * radius around `p`), with what was wrong at `p`. Null when there is no free spot within reach.
 */
export function freeSpot(room: Room, p: AB): { at: AB; problem: Problem | null } | null {
  // Where it is wanted is checked with a little slack, so a spot this function found is never moved again.
  const problem = problemAt(room, p, SLACK);
  if (!problem) return { at: p, problem: null };
  for (let r = room.step; r <= room.reach; r += room.step) {
    const n = Math.min(72, Math.max(12, Math.round((2 * Math.PI * r) / room.step)));
    let found: AB | null = null;
    let foundTurn = Infinity;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const q = { a: p.a + Math.cos(t) * r, b: p.b + Math.sin(t) * r };
      // On a ring, prefer going further into the store (away from the door), then the smallest turn.
      const turn = Math.abs(Math.atan2(Math.sin(t - Math.PI / 2), Math.cos(t - Math.PI / 2)));
      if (turn < foundTurn && !problemAt(room, q)) {
        found = q;
        foundTurn = turn;
      }
    }
    if (found) return { at: found, problem };
  }
  return null;
}

/** "Fits" for a store outline: the point and a ring of `room` metres around it are inside the polygon. */
export function insideWithRoom(outline: AB[], room: number): (p: AB) => boolean {
  const ring = outline.map((q) => [q.a, q.b] as const);
  const inside = (a: number, b: number) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ai, bi] = ring[i];
      const [aj, bj] = ring[j];
      if (bi > b !== bj > b && a < ((aj - ai) * (b - bi)) / (bj - bi) + ai) hit = !hit;
    }
    return hit;
  };
  return (p) => inside(p.a, p.b) && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => inside(p.a + Math.cos((k * Math.PI) / 4) * room, p.b + Math.sin((k * Math.PI) / 4) * room));
}
