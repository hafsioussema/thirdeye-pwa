// Turns the laid-out store (interior.ts) into a few merged geometries: fixtures (shelving, fridges, checkouts),
// products (textured fronts), glass, ceiling light units and contact shadows.
import { type BufferGeometry, Color } from "three";
import { floorQuads, type Face, type Solid, solids, type Window } from "./geometry";
import { DEPARTMENTS, type Department, type Gondola, type Interior } from "./interior";
import { standBlock } from "./stand-kit";
import { BAND, PRODUCT_BANDS, PRODUCT_METRES, random } from "./textures";

export type Furnished = { fixtures: BufferGeometry; products: BufferGeometry; glass: BufferGeometry; lights: BufferGeometry; shadows: BufferGeometry };

const rgb = (css: string): [number, number, number] => {
  const c = new Color(css);
  return [c.r, c.g, c.b];
};

// Materials of a real store (painted metal, plastic, enamel), not interface colours.
const METAL = rgb("hsl(210, 8%, 82%)");
const PLINTH = rgb("hsl(210, 8%, 30%)");
const PRICE = rgb("hsl(48, 70%, 88%)");
const ENAMEL = rgb("hsl(200, 10%, 94%)");
const DARK = rgb("hsl(210, 10%, 16%)");
const LIT = rgb("hsl(190, 30%, 97%)");
const WOOD = rgb("hsl(30, 38%, 52%)");
const WOOD_DARK = rgb("hsl(25, 30%, 32%)");
const ICE = rgb("hsl(200, 45%, 90%)");
/** Department colours, on the fascia over each gondola and on the hanging signs. */
export const deptColour = (dept: Department) => `hsl(${(DEPARTMENTS.indexOf(dept) * 47 + 160) % 360}, 55%, 42%)`;
/** Which products fill a department's shelves (texture bands, textures.ts). */
const SHELF_BANDS: Record<Department, number[]> = {
  fresh: [BAND.fruit], drinks: [BAND.bottles], bakery: [BAND.bread], dairy: [BAND.jars, BAND.bottles], snacks: [BAND.packs, BAND.boxes],
  household: [BAND.boxes], beauty: [BAND.jars, BAND.packs], breakfast: [BAND.boxes, BAND.packs], frozen: [BAND.boxes], baby: [BAND.boxes, BAND.packs],
  pets: [BAND.boxes], telecom: [BAND.packs],
};

/** The texture window of product band `band`, `metres` long, starting at `offset`. */
const band = (k: number, metres: number, offset: number): Window => [offset, 1 - (k + 1) / PRODUCT_BANDS, offset + metres / PRODUCT_METRES, 1 - k / PRODUCT_BANDS];
/** Sides and tops of product blocks: the dark row under the products. */
const rest = (k: number): Window => [0, 1 - (k + 1) / PRODUCT_BANDS + 0.001, 0.01, 1 - (k + 1) / PRODUCT_BANDS + 0.004];

/** Fresh produce: two-tier market tables of wooden crates full of fruit and vegetables. */
function market(g: Gondola, rnd: () => number, fixtures: Solid[], products: Solid[]) {
  const { a, b, d: len } = g;
  fixtures.push({ a, b, base: 0, w: g.w, d: len, h: 0.6, rgb: WOOD_DARK });
  fixtures.push({ a, b, base: 0.6, w: 0.5, d: len, h: 0.18, rgb: WOOD_DARK });
  const crates = Math.max(1, Math.floor(len / 0.52));
  const size = len / crates;
  for (let k = 0; k < crates; k++) {
    const cb = b - len / 2 + (k + 0.5) * size;
    for (const side of [-1, 1]) {
      for (const [off, base] of [[0.47, 0.6], [0.2, 0.78]] as const) {
        // Each crate shows one kind of produce: a 128 px column of the fruit band, 0.3 m × 0.5 m of it.
        const column = Math.floor(rnd() * 8);
        const half = rnd() < 0.5 ? 0 : 0.5;
        const v0 = 1 - (BAND.fruit + 1) / PRODUCT_BANDS + (half * 0.92 + 0.04) / PRODUCT_BANDS;
        const window: Window = [(column * 128 + 24) / 1024, v0, (column * 128 + 24 + 77) / 1024, v0 + 0.46 / PRODUCT_BANDS];
        products.push({ a: a + side * off, b: cb, base, w: 0.3, d: size - 0.04, h: 0.13, front: { face: "+y", window, rest: rest(BAND.fruit) } });
      }
    }
  }
}

/** Frozen food: chest freezers with packs under a glass lid. */
function freezers(g: Gondola, rnd: () => number, fixtures: Solid[], glass: Solid[]) {
  const { a, b, d: len } = g;
  fixtures.push({ a, b, base: 0, w: g.w, d: len, h: 0.62, rgb: ENAMEL });
  fixtures.push({ a, b, base: 0.62, w: g.w - 0.12, d: len - 0.12, h: 0.02, rgb: ICE });
  for (const side of [-1, 1]) fixtures.push({ a: a + side * (g.w / 2 - 0.03), b, base: 0.62, w: 0.06, d: len, h: 0.24, rgb: ENAMEL });
  for (const end of [-1, 1]) fixtures.push({ a, b: b + end * (len / 2 - 0.03), base: 0.62, w: g.w, d: 0.06, h: 0.24, rgb: ENAMEL });
  for (let y = -len / 2 + 0.2; y < len / 2 - 0.2; y += 0.26) {
    for (const x of [-0.42, -0.14, 0.14, 0.42]) {
      if (rnd() < 0.12) continue; // a gap here and there, as in a real freezer
      const c = new Color().setHSL(rnd(), 0.55, 0.45 + rnd() * 0.15);
      fixtures.push({ a: a + x, b: b + y, base: 0.64, w: 0.24, d: 0.2, h: 0.04 + rnd() * 0.05, rgb: [c.r, c.g, c.b] });
    }
  }
  glass.push({ a, b, base: 0.85, w: g.w - 0.08, d: len - 0.08, h: 0.01 });
}

/** The telecom corner: display tables of phones with a screen wall in the middle. */
function telecom(g: Gondola, fixtures: Solid[]) {
  const { a, b, d: len } = g;
  fixtures.push({ a, b, base: 0, w: g.w, d: len, h: 0.86, rgb: DARK });
  fixtures.push({ a, b, base: 0.86, w: g.w + 0.06, d: len + 0.06, h: 0.04, rgb: ENAMEL });
  fixtures.push({ a, b, base: 0.9, w: 0.08, d: len, h: 1.0, rgb: rgb(deptColour("telecom")) });
  for (let y = -len / 2 + 0.6; y < len / 2 - 0.4; y += 1.2) {
    for (const side of [-1, 1]) fixtures.push({ a: a + side * 0.05, b: b + y, base: 1.25, w: 0.01, d: 0.9, h: 0.5, rgb: DARK });
  }
  for (let y = -len / 2 + 0.2; y < len / 2 - 0.1; y += 0.32) {
    for (const side of [-1, 1]) {
      fixtures.push({ a: a + side * 0.4, b: b + y, base: 0.9, w: 0.09, d: 0.17, h: 0.012, rgb: DARK });
      fixtures.push({ a: a + side * 0.4, b: b + y, base: 0.912, w: 0.075, d: 0.15, h: 0.002, rgb: LIT });
      fixtures.push({ a: a + side * 0.4, b: b + y + 0.1, base: 0.9, w: 0.04, d: 0.03, h: 0.07, rgb: METAL }); // anti-theft stand
    }
  }
}

export function furnish(interior: Interior, accent: string): Furnished {
  const rnd = random(interior.gondolas.length * 31 + interior.stands.length);
  const fixtures: Solid[] = [];
  const products: Solid[] = [];
  const glass: Solid[] = [];
  const shadows: { a: number; b: number; w: number; d: number }[] = [];
  const LEVELS = [0.12, 0.52, 0.92, 1.32];
  const pick = (d: Department) => SHELF_BANDS[d][Math.floor(rnd() * SHELF_BANDS[d].length)];

  for (const g of interior.gondolas) {
    const { a, b, d: len } = g;
    shadows.push({ a, b, w: g.w + 0.7, d: len + 0.7 });
    if (g.dept === "fresh") {
      market(g, rnd, fixtures, products);
      continue;
    }
    if (g.dept === "frozen") {
      freezers(g, rnd, fixtures, glass);
      continue;
    }
    if (g.dept === "telecom") {
      telecom(g, fixtures);
      continue;
    }
    // Shelving: wood for the bakery, a lit white back for dairy, painted metal elsewhere.
    const board = g.dept === "bakery" ? WOOD : METAL;
    fixtures.push({ a, b, base: 0, w: g.w, d: len, h: 0.12, rgb: g.dept === "bakery" ? WOOD_DARK : PLINTH });
    fixtures.push({ a, b, base: 0.12, w: 0.06, d: len, h: g.h - 0.12, rgb: g.dept === "dairy" ? LIT : g.dept === "bakery" ? WOOD_DARK : METAL });
    // Department colour: a fascia strip along both faces of the top, not a slab (seen from below at eye height).
    for (const side of [-1, 1]) fixtures.push({ a: a + side * (g.w / 2 - 0.015), b, base: g.h - 0.1, w: 0.03, d: len, h: 0.14, rgb: rgb(deptColour(g.dept)) });
    fixtures.push({ a, b, base: g.h, w: g.w, d: len, h: 0.03, rgb: METAL });
    // End caps: shelves of products facing the cross aisles, as in real stores.
    for (const end of [-1, 1]) {
      const eb = b + end * (len / 2 + 0.02);
      fixtures.push({ a, b: eb, base: 0, w: g.w, d: 0.04, h: g.h, rgb: board });
      for (const y of LEVELS) {
        const k = pick(g.dept);
        fixtures.push({ a, b: eb + end * 0.2, base: y, w: g.w, d: 0.38, h: 0.025, rgb: board });
        products.push({ a, b: eb + end * 0.18, base: y + 0.025, w: g.w - 0.08, d: 0.32, h: 0.34, front: { face: end < 0 ? "+z" : "-z", window: band(k, g.w, rnd() * 4), rest: rest(k) } });
      }
    }
    for (const side of [-1, 1]) {
      const face: Face = side > 0 ? "+x" : "-x";
      for (const y of LEVELS) {
        fixtures.push({ a: a + side * 0.33, b, base: y, w: 0.6, d: len, h: 0.025, rgb: board });
        fixtures.push({ a: a + side * 0.635, b, base: y - 0.012, w: 0.02, d: len, h: 0.04, rgb: PRICE });
        const k = pick(g.dept);
        products.push({ a: a + side * 0.31, b, base: y + 0.025, w: 0.44, d: len - 0.04, h: 0.34, front: { face, window: band(k, len, rnd() * 4), rest: rest(k) } });
      }
    }
  }

  for (const f of interior.fridges) {
    const { a, b } = f;
    const front = b - f.d / 2; // towards the entrance
    fixtures.push({ a, b, base: 0, w: f.w, d: f.d, h: 0.25, rgb: ENAMEL });
    fixtures.push({ a, b, base: f.h - 0.3, w: f.w, d: f.d, h: 0.3, rgb: ENAMEL });
    for (const side of [-1, 1]) fixtures.push({ a: a + side * (f.w / 2 - 0.025), b, base: 0.25, w: 0.05, d: f.d, h: f.h - 0.55, rgb: ENAMEL });
    fixtures.push({ a, b: b + f.d / 2 - 0.04, base: 0.25, w: f.w - 0.1, d: 0.04, h: f.h - 0.55, rgb: LIT });
    for (const y of [0.3, 0.72, 1.14, 1.56]) {
      fixtures.push({ a, b, base: y - 0.02, w: f.w - 0.1, d: f.d - 0.15, h: 0.02, rgb: METAL });
      const k = y > 1 ? BAND.bottles : BAND.jars; // drinks on top, dairy below
      products.push({ a, b: b + 0.05, base: y, w: f.w - 0.12, d: 0.5, h: 0.36, front: { face: "+z", window: band(k, f.w, rnd() * 4), rest: rest(k) } });
    }
    glass.push({ a, b: front + 0.01, base: 0.25, w: f.w - 0.06, d: 0.01, h: f.h - 0.55 });
    shadows.push({ a, b, w: f.w + 0.4, d: f.d + 0.6 });
  }

  for (const c of interior.checkouts) {
    const { a, b } = c;
    fixtures.push({ a, b, base: 0, w: c.w, d: c.d, h: c.h, rgb: ENAMEL });
    fixtures.push({ a, b: b + 0.2, base: c.h, w: c.w * 0.6, d: c.d * 0.7, h: 0.02, rgb: DARK });
    fixtures.push({ a: a + c.w / 2 - 0.1, b: b - c.d / 2 + 0.2, base: c.h, w: 0.06, d: 0.06, h: 1.1, rgb: METAL });
    fixtures.push({ a: a + c.w / 2 - 0.1, b: b - c.d / 2 + 0.2, base: c.h + 1.1, w: 0.28, d: 0.28, h: 0.2, rgb: rgb(accent) });
    shadows.push({ a, b, w: c.w + 0.5, d: c.d + 0.5 });
  }

  for (const s of interior.stands) {
    const x = standBlock(s);
    shadows.push({ ...x, w: x.w + 0.4, d: x.d + 0.4 });
  }

  const lights: Solid[] = interior.lights.map((l) => ({ a: l.a, b: l.b, base: interior.height - 0.06, w: 0.34, d: 1.4, h: 0.05 }));
  return { fixtures: solids(fixtures), products: solids(products), glass: solids(glass), lights: solids(lights), shadows: floorQuads(shadows) };
}
