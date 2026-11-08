import type { LayoutObject } from './schema';

export interface ObjectPart { position: [number, number, number]; size: [number, number, number]; accent?: boolean }
/** Normalized geometry shared by library previews and placed 3D equipment. */
export function objectParts(type: LayoutObject['type']): ObjectPart[] {
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, accent = false): ObjectPart => ({ position: [x, y, z], size: [w, h, d], accent });
  const legs = [-0.4, 0.4].flatMap(x => [-0.35, 0.35].map(z => box(x, 0.25, z, 0.08, 0.5, 0.08)));
  switch (type) {
    case 'shelf': return [box(0, 0.5, -0.46, 1, 1, 0.08), ...[0.08, 0.38, 0.68, 0.98].map(y => box(0, y, 0, 1, 0.04, 1, true)), ...[-0.46, 0.46].map(x => box(x, 0.5, 0, 0.06, 1, 1))];
    case 'fridge': return [box(0, 0.5, -0.44, 1, 1, 0.12), ...[-0.46, 0.46].map(x => box(x, 0.5, 0, 0.08, 1, 1)), ...[0.05, 0.35, 0.65, 0.95].map(y => box(0, y, 0, 1, 0.06, 1, true)), box(0.2, 0.5, 0.51, 0.04, 0.3, 0.04)];
    case 'freezer': return [box(0, 0.43, 0, 1, 0.86, 1), box(0, 0.91, 0, 0.92, 0.08, 0.9, true), box(0, 0.98, 0.3, 0.25, 0.04, 0.06)];
    case 'checkout': return [box(-0.28, 0.45, 0, 0.44, 0.9, 0.9), box(0, 0.78, 0, 1, 0.12, 1), box(0.2, 0.86, 0, 0.55, 0.04, 0.7, true), box(-0.28, 0.97, -0.22, 0.25, 0.06, 0.22, true)];
    case 'desk': return [...legs, box(0, 0.55, 0, 1, 0.1, 1), box(0, 0.82, 0.4, 1, 0.35, 0.1, true)];
    case 'pallet': return [...[-0.4, 0, 0.4].map(x => box(x, 0.2, 0, 0.14, 0.4, 1)), ...[-0.4, -0.2, 0, 0.2, 0.4].map(z => box(0, 0.48, z, 1, 0.12, 0.12)), box(0, 0.77, 0, 0.65, 0.45, 0.65, true)];
    case 'carts': return [...legs.map(p => ({ ...p, size: [0.1, 0.18, 0.1] as [number, number, number], position: [p.position[0], 0.09, p.position[2]] as [number, number, number] })), box(0, 0.32, 0, 0.8, 0.08, 0.8), ...[-0.4, 0.4].map(x => box(x, 0.55, 0, 0.05, 0.45, 0.8, true)), box(0, 0.55, -0.4, 0.8, 0.45, 0.05), box(0, 0.95, 0.4, 1, 0.08, 0.08, true)];
    case 'display': return [box(0, 0.04, 0, 0.7, 0.08, 1), box(0, 0.4, 0, 0.1, 0.75, 0.3), box(0, 0.75, 0, 1, 0.5, 0.5, true)];
    case 'entrance': return [box(-0.46, 0.5, 0, 0.08, 1, 0.3), box(0.46, 0.5, 0, 0.08, 1, 0.3), box(0, 0.95, 0, 1, 0.1, 0.3, true)];
    case 'stand': case 'kiosk': case 'sampling': return [box(0, 0.25, 0, 1, 0.5, 0.7), box(0, 0.53, 0, 1, 0.06, 1, true), ...[-0.45, 0.45].map(x => box(x, 0.75, -0.35, 0.06, 0.5, 0.06)), box(0, 0.97, -0.35, 1, 0.06, 0.5, true)];
    default: return [box(0, 0.5, 0, 1, 1, 1)];
  }
}

export const objectCategories = [
  { id: 'promotion', types: ['stand', 'sampling', 'kiosk', 'display'] },
  { id: 'shelving', types: ['shelf', 'fridge', 'freezer', 'pallet'] },
  { id: 'service', types: ['checkout', 'desk', 'carts'] },
  { id: 'structure', types: ['wall', 'column', 'entrance'] },
  { id: 'floor', types: ['aisle', 'restricted'] },
] as const satisfies ReadonlyArray<{ id: string; types: readonly LayoutObject['type'][] }>;

/** Case and accent insensitive match on any of the given labels. */
export function matchesSearch(query: string, ...labels: string[]) {
  const fold = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
  const q = fold(query);
  return !q || labels.some(label => fold(label).includes(q));
}
