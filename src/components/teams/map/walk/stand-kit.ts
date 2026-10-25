// The stand templates of the walk-through: what each one takes on the floor and where its promoters stand. A stand
// added from a template (catalog stores) uses its own; a stand that only comes from assignments is a counter.
// Local metres of the stand: x to its right as you face it, z towards its front (where shoppers come from). No
// three.js here, so it is unit tested.
import type { StandTemplate } from "@/lib/stores/schemas";
import type { AB } from "../store-floor";

export type KitStand = { a: number; b: number; face: AB; config?: { template: StandTemplate } | null };

type Kit = {
  /** What blocks the floor, around (x, z): `w` across, `d` deep. */
  body: { x: number; z: number; w: number; d: number };
  /** Where the first promoter stands, and how the next ones line up (1 to 3 shown). */
  promoter: { x: number; z: number; step: [number, number] };
};

export const KITS: Record<StandTemplate, Kit> = {
  // A counter with a roll-up banner, the promoter behind it.
  counter: { body: { x: 0.2, z: -0.3, w: 2.6, d: 1.6 }, promoter: { x: 0, z: -0.75, step: [0.55, 0] } },
  // A round promo island with a header over it, the promoter in front.
  island: { body: { x: 0, z: 0, w: 2.4, d: 2.4 }, promoter: { x: 0, z: 1.45, step: [0.6, 0] } },
  // A slim totem with a tablet on a stand, the promoter beside it.
  totem: { body: { x: 0.05, z: 0, w: 2.1, d: 0.8 }, promoter: { x: 0.8, z: 0.15, step: [0.55, 0] } },
  // An end-of-aisle shelf in the brand's colours, the promoter beside it.
  endcap: { body: { x: 0, z: -0.1, w: 2.2, d: 0.8 }, promoter: { x: 1.4, z: 0.35, step: [0.55, 0] } },
  // A pop-up booth: printed back wall, side walls, a counter; the promoter inside.
  popup: { body: { x: 0, z: -0.15, w: 3.1, d: 2.1 }, promoter: { x: 0, z: -0.35, step: [0.6, 0] } },
  // A phone bar: a long table of phones in front of a light box; the promoter behind the table.
  telecom: { body: { x: 0, z: -0.45, w: 2.5, d: 1.6 }, promoter: { x: 0, z: -0.72, step: [0.6, 0] } },
};

export const templateOf = (s: Pick<KitStand, "config">): StandTemplate => s.config?.template ?? "counter";

/** A local point of the stand, in plan metres. Local +z is the stand's front (`face`), +x is (-face.b, face.a). */
export function standPoint(s: KitStand, x: number, z: number): AB {
  return { a: s.a - s.face.b * x + s.face.a * z, b: s.b + s.face.a * x + s.face.b * z };
}

/** Local spots of the promoters shown on a stand (at most 3), centred on the template's first spot. */
export function promoterSlots(template: StandTemplate, count: number): { x: number; z: number }[] {
  const { x, z, step } = KITS[template].promoter;
  const n = Math.min(3, Math.max(1, count));
  return Array.from({ length: n }, (_, i) => {
    const k = i - (n - 1) / 2;
    return { x: x + k * step[0], z: z + k * step[1] };
  });
}

/** Where the stand's promoter stands (the camera looks there, the name tag floats over it). */
export function promoterAt(s: KitStand): AB {
  const { x, z } = KITS[templateOf(s)].promoter;
  return standPoint(s, x, z);
}

/** The floor the stand takes, as a box along the plan's axes (its body turned with the stand). */
export function standBlock(s: KitStand): { a: number; b: number; w: number; d: number } {
  const { x, z, w, d } = KITS[templateOf(s)].body;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => standPoint(s, x + (i * w) / 2, z + (j * d) / 2));
  const as = corners.map((p) => p.a);
  const bs = corners.map((p) => p.b);
  const [a0, a1, b0, b1] = [Math.min(...as), Math.max(...as), Math.min(...bs), Math.max(...bs)];
  return { a: (a0 + a1) / 2, b: (b0 + b1) / 2, w: a1 - a0, d: b1 - b0 };
}

/** Text that reads on a brand colour (a "#RRGGBB" from the stand): near black on light colours, white on dark ones (WCAG luminance). */
export function textOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Contrast with white (1.05 / (L + 0.05)) against contrast with near black ((L + 0.05) / 0.06).
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.06 ? "hsl(0, 0%, 100%)" : "hsl(0, 0%, 8%)";
}
