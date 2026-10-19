import { z } from 'zod';
import {
  standFitsAndFree,
  type StandPositionInput,
  type StandFitsResult,
} from './stand-geometry';

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

export const wallItemSchema = z.strictObject({
  position: z.tuple([z.number(), z.number(), z.number()]),
  size: z.tuple([z.number(), z.number(), z.number()]),
  rotationY: z.number().optional(),
});

export const columnItemSchema = z.strictObject({
  position: z.tuple([z.number(), z.number(), z.number()]),
  radius: z.number().min(0.1).max(5).optional(),
});

export const benchItemSchema = z.strictObject({
  position: z.tuple([z.number(), z.number(), z.number()]),
  rotationY: z.number().optional(),
});

export const plantItemSchema = z.strictObject({
  position: z.tuple([z.number(), z.number(), z.number()]),
});

export const shopItemSchema = z.strictObject({
  name: z.string().min(1).max(80),
  rect: z.strictObject({
    x: z.number(),
    z: z.number(),
    width: z.number().min(1),
    depth: z.number().min(0.05).optional(),
  }),
});

export const entranceItemSchema = z.strictObject({
  name: z.string().min(1).max(80),
  position: z.tuple([z.number(), z.number(), z.number()]),
  width: z.number().min(1).optional(),
});

export const zoneItemSchema = z.strictObject({
  name: z.string().min(1).max(80),
  polygon: z.array(
    z.strictObject({
      x: z.number(),
      z: z.number(),
    }),
  ),
});

export const floorPlanSchema = z.strictObject({
  version: z.literal(1).default(1),
  widthM: z.number().min(10).max(200),
  depthM: z.number().min(10).max(200),
  heightM: z.number().min(3).max(30),
  walls: z.array(wallItemSchema).default([]),
  columns: z.array(columnItemSchema).default([]),
  benches: z.array(benchItemSchema).default([]),
  plants: z.array(plantItemSchema).default([]),
  shops: z.array(shopItemSchema).default([]),
  entrances: z.array(entranceItemSchema).default([]),
  zones: z.array(zoneItemSchema).default([]),
  theme: z.enum(['modern', 'warm', 'dark', 'default']).optional(),
});

export type FloorPlan = z.infer<typeof floorPlanSchema>;
export type WallItem = z.infer<typeof wallItemSchema>;
export type ColumnItem = z.infer<typeof columnItemSchema>;
export type BenchItem = z.infer<typeof benchItemSchema>;
export type PlantItem = z.infer<typeof plantItemSchema>;
export type ShopItem = z.infer<typeof shopItemSchema>;
export type EntranceItem = z.infer<typeof entranceItemSchema>;
export type ZoneItem = z.infer<typeof zoneItemSchema>;

// ---------------------------------------------------------------------------
// Standard Template Presets
// ---------------------------------------------------------------------------

export const CARREFOUR_FLOOR_PLAN: FloorPlan = {
  version: 1,
  widthM: 32,
  depthM: 22,
  heightM: 5.5,
  walls: [
    { position: [0, 2.75, -11], size: [32, 5.5, 0.2], rotationY: 0 },
    { position: [-16, 2.75, 0], size: [22, 5.5, 0.2], rotationY: Math.PI / 2 },
    { position: [16, 2.75, 0], size: [22, 5.5, 0.2], rotationY: -Math.PI / 2 },
  ],
  columns: [
    { position: [-4.5, 0, 1], radius: 0.6 },
    { position: [4.5, 0, 1], radius: 0.6 },
  ],
  benches: [
    { position: [-7.5, 0, 1.2], rotationY: 0 },
    { position: [7.5, 0, 1.2], rotationY: 0 },
  ],
  plants: [
    { position: [-13.5, 0, -8.5] },
    { position: [13.5, 0, -8.5] },
    { position: [-13.5, 0, 6.5] },
    { position: [13.5, 0, 6.5] },
  ],
  shops: [
    { name: 'MODA 21', rect: { x: -10.5, z: -10.8, width: 4.8, depth: 0.2 } },
    { name: 'PHARMA+', rect: { x: -3.5, z: -10.8, width: 4.8, depth: 0.2 } },
    { name: 'SPORT ZONE', rect: { x: 3.5, z: -10.8, width: 4.8, depth: 0.2 } },
    { name: 'CAFÉ LAC', rect: { x: 10.5, z: -10.8, width: 4.8, depth: 0.2 } },
  ],
  entrances: [{ name: 'Entrée Principale', position: [0, 0, 11], width: 6 }],
  zones: [
    {
      name: 'Entrée & Parvis',
      polygon: [
        { x: -16, z: 5 },
        { x: 16, z: 5 },
        { x: 16, z: 11 },
        { x: -16, z: 11 },
      ],
    },
    {
      name: 'Allée centrale',
      polygon: [
        { x: -6, z: -11 },
        { x: 6, z: -11 },
        { x: 6, z: 5 },
        { x: -6, z: 5 },
      ],
    },
    {
      name: 'Galerie marchande',
      polygon: [
        { x: -16, z: -11 },
        { x: -6, z: -11 },
        { x: -6, z: 5 },
        { x: -16, z: 5 },
      ],
    },
  ],
  theme: 'modern',
};

export const GEANT_FLOOR_PLAN: FloorPlan = {
  version: 1,
  widthM: 40,
  depthM: 28,
  heightM: 6.5,
  walls: [
    { position: [0, 3.25, -14], size: [40, 6.5, 0.2], rotationY: 0 },
    { position: [-20, 3.25, 0], size: [28, 6.5, 0.2], rotationY: Math.PI / 2 },
    { position: [20, 3.25, 0], size: [28, 6.5, 0.2], rotationY: -Math.PI / 2 },
  ],
  columns: [
    { position: [-6, 0, 2], radius: 0.7 },
    { position: [6, 0, 2], radius: 0.7 },
  ],
  benches: [
    { position: [-10, 0, 2], rotationY: 0 },
    { position: [10, 0, 2], rotationY: 0 },
  ],
  plants: [
    { position: [-16, 0, -11] },
    { position: [16, 0, -11] },
    { position: [-16, 0, 9] },
    { position: [16, 0, 9] },
  ],
  shops: [
    { name: 'ELECTRO PRO', rect: { x: -12, z: -13.8, width: 5.5, depth: 0.2 } },
    { name: 'BEAUTY STORE', rect: { x: -4, z: -13.8, width: 5.5, depth: 0.2 } },
    { name: 'COFFEE BREAK', rect: { x: 4, z: -13.8, width: 5.5, depth: 0.2 } },
    { name: 'FASHION HUB', rect: { x: 12, z: -13.8, width: 5.5, depth: 0.2 } },
  ],
  entrances: [{ name: 'Entrée Galerie Géant', position: [0, 0, 14], width: 8 }],
  zones: [
    {
      name: 'Atrium central',
      polygon: [
        { x: -8, z: -14 },
        { x: 8, z: -14 },
        { x: 8, z: 8 },
        { x: -8, z: 8 },
      ],
    },
    {
      name: 'Allée Multimédia',
      polygon: [
        { x: -20, z: -14 },
        { x: -8, z: -14 },
        { x: -8, z: 8 },
        { x: -20, z: 8 },
      ],
    },
  ],
  theme: 'warm',
};

// ---------------------------------------------------------------------------
// Pure Coordinate Helpers
// ---------------------------------------------------------------------------

export type WorldPoint = [number, number, number] & { x: number; y: number; z: number };

/**
 * Transforms normalized 2D floor spot [0..1, 0..1] to 3D world coordinates [x, y, z] in meters.
 * Reproduces existing formula exactly:
 *   x = (spot.x - 0.5) * (widthM - 6)
 *   z = (spot.y - 0.5) * (depthM - 6)
 *   y = 0.05
 */
export function floorSpotToWorld(
  plan: Pick<FloorPlan, 'widthM' | 'depthM'>,
  spot: { x: number; y: number },
): WorldPoint {
  const x = (spot.x - 0.5) * (plan.widthM - 6);
  const y = 0.05;
  const z = (spot.y - 0.5) * (plan.depthM - 6);
  const pt = [x, y, z] as WorldPoint;
  pt.x = x;
  pt.y = y;
  pt.z = z;
  return pt;
}

/**
 * Inverts 3D world coordinates [x, z] in meters back to normalized 2D floor spot [0..1, 0..1].
 * Clamped between 0.05 and 0.95.
 */
export function worldToFloorSpot(
  plan: Pick<FloorPlan, 'widthM' | 'depthM'>,
  point: { x: number; z: number },
): { x: number; y: number } {
  const spanX = Math.max(1, plan.widthM - 6);
  const spanZ = Math.max(1, plan.depthM - 6);
  const normX = Math.min(0.95, Math.max(0.05, point.x / spanX + 0.5));
  const normY = Math.min(0.95, Math.max(0.05, point.z / spanZ + 0.5));
  return { x: normX, y: normY };
}

export type ValidateFloorPlanResult =
  | { ok: true; success: true; data: FloorPlan; error?: undefined }
  | { ok: false; success: false; data?: undefined; error: string };

/**
 * Validates a floor plan structure, bounding sizes, and limits.
 */
export function validateFloorPlan(input: unknown): ValidateFloorPlanResult {
  const parsed = floorPlanSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      success: false,
      error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', '),
    };
  }

  const plan = parsed.data;
  if (plan.widthM < 10 || plan.depthM < 10) {
    return {
      ok: false,
      success: false,
      error: 'Les dimensions du magasin doivent être d’au moins 10m x 10m.',
    };
  }

  return { ok: true, success: true, data: plan };
}

/**
 * Verifies that a stand candidate fits within the given floor plan dimensions
 * and does not collide with existing stands.
 */
export function standFitsInFloorPlan(
  plan: FloorPlan,
  candidate: StandPositionInput,
  existingStands: StandPositionInput[],
  minDistance = 0.5,
): StandFitsResult {
  return standFitsAndFree(candidate, existingStands, {
    roomWidth: plan.widthM,
    roomDepth: plan.depthM,
    minDistance,
  });
}
