import { z } from 'zod';
import type { FloorPlan } from '@/lib/spaces/floor-plan';

export const objectTypes = ['wall', 'shelf', 'fridge', 'freezer', 'checkout', 'carts', 'desk', 'pallet', 'stand', 'sampling', 'kiosk', 'display', 'column', 'entrance', 'aisle', 'zone', 'restricted'] as const;
const coordinate = z.number().min(-200).max(200);
export const layoutObjectSchema = z.strictObject({
  id: z.string().min(1).max(80),
  type: z.enum(objectTypes),
  name: z.string().trim().min(1).max(120),
  x: coordinate, z: coordinate,
  width: z.number().min(0.1).max(200),
  depth: z.number().min(0.1).max(200),
  height: z.number().min(0.05).max(30),
  rotation: z.number().min(-Math.PI * 2).max(Math.PI * 2),
  locked: z.boolean(),
  visible: z.boolean(),
  visibility: z.enum(['company', 'owner']),
  provenance: z.enum(['manual', 'detected', 'confirmed']),
  polygon: z.array(z.strictObject({ x: coordinate, z: coordinate })).min(3).max(100).optional(),
  material: z.enum(['neutral', 'brand', 'metal', 'matte']).optional(),
  linkedSpaceId: z.string().regex(/^[0-9a-f]{24}$/i).optional(),
});
export const blueprintSchema = z.strictObject({
  name: z.string().min(1).max(180),
  sourceSvg: z.string().max(3_000_000).optional(),
  sourceFormat: z.enum(['image', 'pdf', 'svg']).optional(),
  sourcePdf: z.string().max(4_000_000).regex(/^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/).optional(),
  page: z.number().int().min(1).max(10000).optional(),
  data: z.string().max(4_000_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/),
  pixelWidth: z.number().int().min(1).max(16000),
  pixelHeight: z.number().int().min(1).max(16000),
});
export const layoutSchema = z.strictObject({
  version: z.literal(1),
  units: z.literal('m'),
  displayUnits: z.enum(['m', 'cm', 'ft']).default('m'),
  width: z.number().min(10).max(200),
  depth: z.number().min(10).max(200),
  height: z.number().min(3).max(30),
  elevation: z.number().min(-100).max(100),
  calibrated: z.boolean(),
  objects: z.array(layoutObjectSchema).max(1000),
  blueprint: blueprintSchema.optional(),
}).superRefine((layout, ctx) => {
  const ids = new Set<string>();
  const links = new Set<string>();
  for (const [i, object] of layout.objects.entries()) {
    if (ids.has(object.id)) ctx.addIssue({ code: 'custom', path: ['objects', i, 'id'], message: 'Duplicate object id' });
    ids.add(object.id);
    if (object.polygon && !['zone', 'aisle', 'restricted'].includes(object.type)) ctx.addIssue({ code: 'custom', path: ['objects', i], message: 'Polygons are supported for floor regions only' });
    if (object.linkedSpaceId) {
      if (object.type !== 'stand' || links.has(object.linkedSpaceId)) ctx.addIssue({ code: 'custom', path: ['objects', i], message: 'Space links must be unique stand objects' });
      links.add(object.linkedSpaceId);
    }
  }
});
export type LayoutObject = z.infer<typeof layoutObjectSchema>;
export type StoreLayout = z.infer<typeof layoutSchema>;
export const saveLayoutBody = z.strictObject({ revision: z.number().int().min(0), layout: layoutSchema });
export const publishLayoutBody = z.strictObject({ revision: z.number().int().min(1) });
export const layoutResponse = z.object({ revision: z.number(), draft: layoutSchema, published: layoutSchema.nullable(), protectedSpaceIds: z.array(z.string()).optional() });
export type LayoutEnvelope = z.infer<typeof layoutResponse>;

export function emptyLayout(): StoreLayout {
  return { version: 1, units: 'm', displayUnits: 'm', width: 32, depth: 22, height: 5.5, elevation: 0, calibrated: false, objects: [] };
}
export function makeObject(type: LayoutObject['type'], id: string, name: string, x = 0, z = 0): LayoutObject {
  const dimensions: Partial<Record<LayoutObject['type'], [number, number, number]>> = {
    wall: [4, 0.2, 3.5], column: [0.6, 0.6, 3.5], entrance: [3, 1, 2.3],
    aisle: [3, 6, 0.05], zone: [4, 4, 0.05], restricted: [3, 3, 0.05], stand: [3, 2, 2.8],
    shelf: [3, 1, 1.8], fridge: [2, 0.9, 2], freezer: [2, 1, 0.9], display: [1, 0.3, 1.8],
  };
  const [width, depth, height] = dimensions[type] ?? [2, 1, 1];
  return { id, type, name, x, z, width, depth, height, rotation: 0, locked: false, visible: true, visibility: type === 'restricted' ? 'owner' : 'company', provenance: 'manual' };
}
export function fromFloorPlan(plan?: FloorPlan | null): StoreLayout {
  if (!plan) return emptyLayout();
  const layout = { ...emptyLayout(), width: plan.widthM, depth: plan.depthM, height: plan.heightM };
  layout.objects = [
    ...plan.walls.map((wall, i) => ({ ...makeObject('wall', `wall-${i}`, `Mur ${i + 1}`), x: wall.position[0], z: wall.position[2], width: wall.size[0], height: wall.size[1], depth: wall.size[2], rotation: wall.rotationY ?? 0 })),
    ...plan.columns.map((col, i) => ({ ...makeObject('column', `column-${i}`, `Pilier ${i + 1}`), x: col.position[0], z: col.position[2], width: (col.radius ?? 0.6) * 2, depth: (col.radius ?? 0.6) * 2, height: plan.heightM })),
  ];
  return layout;
}
