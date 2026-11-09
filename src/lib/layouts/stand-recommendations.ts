import { corners, overlaps } from './geometry';
import { makeObject, type LayoutObject, type StoreLayout } from './schema';

export type SuggestionReason = 'entrance' | 'aisle' | 'checkout' | 'shelfEnd' | 'open';
export interface StandSuggestion { id: string; x: number; z: number; rotation: number; width: number; depth: number; score: number; reasons: SuggestionReason[] }
export interface SuggestionOptions { count?: number; width?: number; depth?: number; step?: number }

/** The rule layoutWarnings applies to a stand, limited to warnings about this stand (others' warnings are ignored). */
export function standFits(stand: LayoutObject, layout: StoreLayout): boolean {
  if (corners(stand).some(p => Math.abs(p.x) > layout.width / 2 + 0.01 || Math.abs(p.z) > layout.depth / 2 + 0.01)) return false;
  return !layout.objects.some(other => other.id !== stand.id && other.type !== 'zone' && overlaps(stand, other, ['entrance', 'aisle'].includes(other.type) ? 0.5 : 0));
}

/** Distance from a point to an object's footprint (0 inside). */
function distanceToBox(o: LayoutObject, x: number, z: number) {
  const c = Math.cos(o.rotation), s = Math.sin(o.rotation), dx = x - o.x, dz = z - o.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.hypot(Math.max(Math.abs(lx) - o.width / 2, 0), Math.max(Math.abs(lz) - o.depth / 2, 0));
}
/** Centres of a shelf's two short ends. */
function shelfEnds(o: LayoutObject) {
  const c = Math.cos(o.rotation), s = Math.sin(o.rotation);
  if (o.width >= o.depth) { const h = o.width / 2; return [{ x: o.x + h * c, z: o.z - h * s }, { x: o.x - h * c, z: o.z + h * s }]; }
  const h = o.depth / 2;
  return [{ x: o.x + h * s, z: o.z + h * c }, { x: o.x - h * s, z: o.z - h * c }];
}
const round = (v: number) => Math.round(v * 100) / 100;
const closeness = (d: number, range: number) => Number.isFinite(d) ? Math.max(0, 1 - d / range) : 0;

/** Rule-based stand spots, best first. Never saved; free and deterministic. */
export function recommendStands(layout: StoreLayout, options: SuggestionOptions = {}): StandSuggestion[] {
  const count = options.count ?? 5, width = options.width ?? 3, depth = options.depth ?? 2;
  // Keep about 4,000 positions per orientation on large floors.
  const step = Math.max(options.step ?? 0.5, Math.sqrt((layout.width * layout.depth) / 4000));
  const of = (type: LayoutObject['type']) => layout.objects.filter(o => o.type === type && o.visible);
  const entrances = of('entrance'), aisles = of('aisle'), checkouts = of('checkout'), shelves = of('shelf'), stands = of('stand');
  const nearest = (list: LayoutObject[], f: (o: LayoutObject) => number) => list.length ? Math.min(...list.map(f)) : Infinity;
  const scored: StandSuggestion[] = [];
  for (const rotation of [0, Math.PI / 2]) {
    const hx = rotation ? depth / 2 : width / 2, hz = rotation ? width / 2 : depth / 2;
    for (let i = 0; ; i++) {
      const x = round(-layout.width / 2 + hx + i * step);
      if (x > layout.width / 2 - hx + 1e-9) break;
      for (let j = 0; ; j++) {
        const z = round(-layout.depth / 2 + hz + j * step);
        if (z > layout.depth / 2 - hz + 1e-9) break;
        if (!standFits({ ...makeObject('stand', 'suggestion', 'suggestion', x, z), width, depth, rotation }, layout)) continue;
        const dEntrance = nearest(entrances, o => Math.hypot(o.x - x, o.z - z));
        const dAisle = nearest(aisles, o => distanceToBox(o, x, z));
        const dCheckout = nearest(checkouts, o => Math.hypot(o.x - x, o.z - z));
        const dShelfEnd = nearest(shelves, o => Math.min(...shelfEnds(o).map(e => Math.hypot(e.x - x, e.z - z))));
        const dStand = nearest(stands, o => Math.hypot(o.x - x, o.z - z));
        const score = 3 * closeness(dEntrance, 15) + 2 * closeness(dAisle, 3) + 1.5 * closeness(dCheckout, 12) + 1.5 * closeness(dShelfEnd, 3) + (Number.isFinite(dStand) ? Math.min(1, dStand / 8) : 1);
        const reasons: SuggestionReason[] = [];
        if (dEntrance <= 6) reasons.push('entrance');
        if (dAisle <= 1.5) reasons.push('aisle');
        if (dCheckout <= 8) reasons.push('checkout');
        if (dShelfEnd <= 2.5) reasons.push('shelfEnd');
        scored.push({ id: `suggestion:${rotation ? 'v' : 'h'}:${x}:${z}`, x, z, rotation, width, depth, score: Math.round(score * 1000) / 1000, reasons: reasons.length ? reasons : ['open'] });
      }
    }
  }
  scored.sort((a, b) => b.score - a.score || a.z - b.z || a.x - b.x || a.rotation - b.rotation);
  const chosen: StandSuggestion[] = [], gap = Math.max(width, depth) + 1;
  for (const s of scored) {
    if (chosen.length >= count) break;
    if (chosen.every(c => Math.hypot(c.x - s.x, c.z - s.z) >= gap)) chosen.push(s);
  }
  return chosen;
}
