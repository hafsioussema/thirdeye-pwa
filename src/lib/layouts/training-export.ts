import { corners } from './geometry';
import type { StoreLayout } from './schema';

/** Layout types the model learns (fridge and freezer both become the "cold" class in ml/eval/convert.py). */
export const TRAINING_TYPES = ['shelf', 'checkout', 'fridge', 'freezer', 'wall', 'column', 'entrance'] as const;
export interface Region { x0: number; z0: number; x1: number; z1: number }
export interface TrainingExport {
  version: 1; image: string; floor: { width: number; depth: number }; region: Region;
  objects: Array<{ type: string; x: number; z: number; width: number; depth: number; rotation: number }>;
}

/** The part of the floor shown in the 2D view (same maths as the editor viewBox), clipped to the floor. */
export function viewRegion(layout: StoreLayout, pan: { x: number; z: number }, zoom: number): Region {
  const w = (layout.width + 4) / zoom, d = (layout.depth + 4) / zoom;
  const clip = (v: number, half: number) => Math.round(Math.min(half, Math.max(-half, v)) * 100) / 100;
  return { x0: clip(pan.x - w / 2, layout.width / 2), z0: clip(pan.z - d / 2, layout.depth / 2), x1: clip(pan.x + w / 2, layout.width / 2), z1: clip(pan.z + d / 2, layout.depth / 2) };
}

/** A labelled section for evaluation. Unconfirmed detections are left out: labels must come from the owner. */
export function trainingExport(layout: StoreLayout, region: Region): TrainingExport {
  if (!layout.blueprint) throw new Error('No reference plan');
  const types = new Set<string>(TRAINING_TYPES);
  const inside = (o: StoreLayout['objects'][number]) => {
    const c = corners(o), xs = c.map(p => p.x), zs = c.map(p => p.z);
    return Math.max(...xs) > region.x0 && Math.min(...xs) < region.x1 && Math.max(...zs) > region.z0 && Math.min(...zs) < region.z1;
  };
  return {
    version: 1, image: layout.blueprint.data, floor: { width: layout.width, depth: layout.depth }, region,
    objects: layout.objects.filter(o => types.has(o.type) && o.provenance !== 'detected' && inside(o))
      .map(({ type, x, z, width, depth, rotation }) => ({ type, x, z, width, depth, rotation })),
  };
}
