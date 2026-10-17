// Many boxes merged into one geometry (one draw call): shelves, products, fridges, checkouts, light units.
// Plan metres become scene metres: x = a (to the right as you walk in), y up, z = -b (into the store is -z).
import { BufferGeometry, Float32BufferAttribute } from "three";

export type Face = "+x" | "-x" | "+z" | "-z" | "+y";
/** A texture window [u0, v0, u1, v1]. */
export type Window = [number, number, number, number];

export type Solid = {
  a: number;
  b: number;
  base: number;
  /** Across (a, x). */
  w: number;
  /** Deep (b, z). */
  d: number;
  h: number;
  /** Linear RGB, 0 to 1. */
  rgb?: [number, number, number];
  /** Texture window of one face (the products' fronts); the other faces use `rest`. */
  front?: { face: Face; window: Window; rest: Window };
};

type V = [number, number, number];
// Each face: outward normal, the viewer's right and up when looking at it.
const FACES: Record<Face | "-y", { n: V; r: V; u: V }> = {
  "+x": { n: [1, 0, 0], r: [0, 0, -1], u: [0, 1, 0] },
  "-x": { n: [-1, 0, 0], r: [0, 0, 1], u: [0, 1, 0] },
  "+z": { n: [0, 0, 1], r: [1, 0, 0], u: [0, 1, 0] },
  "-z": { n: [0, 0, -1], r: [-1, 0, 0], u: [0, 1, 0] },
  "+y": { n: [0, 1, 0], r: [1, 0, 0], u: [0, 0, -1] },
  "-y": { n: [0, -1, 0], r: [1, 0, 0], u: [0, 0, 1] },
};

export function solids(list: Solid[]): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (const s of list) {
    const c: V = [s.a, s.base + s.h / 2, -s.b];
    const half: V = [s.w / 2, s.h / 2, s.d / 2];
    const rgb = s.rgb ?? [1, 1, 1];
    for (const [name, f] of Object.entries(FACES) as [Face | "-y", (typeof FACES)["+x"]][]) {
      const extent = (v: V) => Math.abs(v[0]) * half[0] + Math.abs(v[1]) * half[1] + Math.abs(v[2]) * half[2];
      const [hn, hr, hu] = [extent(f.n), extent(f.r), extent(f.u)];
      const win = s.front ? (s.front.face === name ? s.front.window : s.front.rest) : ([0, 0, 1, 1] as Window);
      const base = pos.length / 3;
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        for (let k = 0; k < 3; k++) pos.push(c[k] + f.n[k] * hn + f.r[k] * hr * i + f.u[k] * hu * j);
        nor.push(...f.n);
        uv.push(i < 0 ? win[0] : win[2], j < 0 ? win[1] : win[3]);
        col.push(...rgb);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/** Flat quads lying on the floor (contact shadows), slightly above it. */
export function floorQuads(list: { a: number; b: number; w: number; d: number }[], y = 0.012): BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const q of list) {
    const base = pos.length / 3;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(q.a + (i * q.w) / 2, y, -q.b - (j * q.d) / 2);
      uv.push(i < 0 ? 0 : 1, j < 0 ? 0 : 1);
    }
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Inside walls: one vertical quad per outline edge, `u` in metres / 4 so the wall texture repeats along it. */
export function walls(outline: { a: number; b: number }[], height: number): BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let u = 0;
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    const len = Math.hypot(q.a - p.a, q.b - p.b);
    const base = pos.length / 3;
    pos.push(p.a, 0, -p.b, q.a, 0, -q.b, q.a, height, -q.b, p.a, height, -p.b);
    uv.push(u, 0, u + len / 4, 0, u + len / 4, 1, u, 1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    u += len / 4;
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
