import { describe, expect, it } from 'vitest';
import {
  CARREFOUR_FLOOR_PLAN,
  GEANT_FLOOR_PLAN,
  validateFloorPlan,
  floorSpotToWorld,
  worldToFloorSpot,
  standFitsInFloorPlan,
  type FloorPlan,
} from '@/lib/spaces/floor-plan';

describe('Data-driven FloorPlan Schema and Presets', () => {
  it('validates CARREFOUR_FLOOR_PLAN preset successfully', () => {
    const result = validateFloorPlan(CARREFOUR_FLOOR_PLAN);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.version).toBe(1);
      expect(result.data.widthM).toBe(32);
      expect(result.data.depthM).toBe(22);
      expect(result.data.heightM).toBe(5.5);
      expect(result.data.walls.length).toBeGreaterThan(0);
      expect(result.data.shops.length).toBe(4);
      expect(result.data.columns.length).toBe(2);
    }
  });

  it('validates GEANT_FLOOR_PLAN preset successfully', () => {
    const result = validateFloorPlan(GEANT_FLOOR_PLAN);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.widthM).toBe(40);
      expect(result.data.depthM).toBe(28);
      expect(result.data.heightM).toBe(6.5);
      expect(result.data.shops.length).toBe(4);
    }
  });

  it('rejects a floor plan with dimensions smaller than 10 meters', () => {
    const invalidPlan = {
      ...CARREFOUR_FLOOR_PLAN,
      widthM: 8,
    };
    const result = validateFloorPlan(invalidPlan);
    expect(result.ok).toBe(false);
  });

  it('rejects a floor plan with unknown fields (strictObject)', () => {
    const invalidPlan = {
      ...CARREFOUR_FLOOR_PLAN,
      unknownHackField: 'malicious',
    };
    const result = validateFloorPlan(invalidPlan);
    expect(result.ok).toBe(false);
  });

  it('rejects an invalid version', () => {
    const invalidPlan = {
      ...CARREFOUR_FLOOR_PLAN,
      version: 999,
    };
    const result = validateFloorPlan(invalidPlan);
    expect(result.ok).toBe(false);
  });
});

describe('FloorSpot to World Coordinates (Backward Compatibility & Math)', () => {
  it('maps center spot (0.5, 0.5) to world origin (0, 0)', () => {
    const world = floorSpotToWorld(CARREFOUR_FLOOR_PLAN, { x: 0.5, y: 0.5 });
    expect(world.x).toBeCloseTo(0, 5);
    expect(world.z).toBeCloseTo(0, 5);
  });

  it('maps bounds spot (0, 0) and (1, 1) to exact bounds in 32x22 room', () => {
    // Math: x = (spot.x - 0.5) * (32 - 6), z = (spot.y - 0.5) * (22 - 6)
    // spot (0,0) -> (-0.5 * 26, -0.5 * 16) -> (-13, -8)
    const minWorld = floorSpotToWorld(CARREFOUR_FLOOR_PLAN, { x: 0, y: 0 });
    expect(minWorld.x).toBeCloseTo(-13, 5);
    expect(minWorld.z).toBeCloseTo(-8, 5);

    // spot (1,1) -> (+0.5 * 26, +0.5 * 16) -> (+13, +8)
    const maxWorld = floorSpotToWorld(CARREFOUR_FLOOR_PLAN, { x: 1, y: 1 });
    expect(maxWorld.x).toBeCloseTo(13, 5);
    expect(maxWorld.z).toBeCloseTo(8, 5);
  });

  it('guarantees bidirectional roundtrip with high precision', () => {
    const originalSpots = [
      { x: 0.15, y: 0.25 },
      { x: 0.5, y: 0.5 },
      { x: 0.78, y: 0.82 },
      { x: 0.33, y: 0.67 },
    ];

    for (const spot of originalSpots) {
      const world = floorSpotToWorld(CARREFOUR_FLOOR_PLAN, spot);
      const back = worldToFloorSpot(CARREFOUR_FLOOR_PLAN, world);
      expect(back.x).toBeCloseTo(spot.x, 4);
      expect(back.y).toBeCloseTo(spot.y, 4);
    }
  });

  it('adapts world coordinates dynamically for custom floor plan dimensions', () => {
    const customPlan: FloorPlan = {
      ...CARREFOUR_FLOOR_PLAN,
      widthM: 50,
      depthM: 30,
    };
    // (50 - 6) = 44, (30 - 6) = 24
    // spot (1, 1) -> (+0.5 * 44, +0.5 * 24) -> (22, 12)
    const world = floorSpotToWorld(customPlan, { x: 1, y: 1 });
    expect(world.x).toBeCloseTo(22, 5);
    expect(world.z).toBeCloseTo(12, 5);
  });
});

describe('Collision & Placement Validation in FloorPlan', () => {
  it('accepts a valid stand in an open walkway', () => {
    const candidate = {
      floorSpot: { x: 0.5, y: 0.5 },
      surfaceArea: 8,
    };
    const result = standFitsInFloorPlan(CARREFOUR_FLOOR_PLAN, candidate, []);
    expect(result.ok).toBe(true);
  });

  it('rejects candidate when placed out of safe bounds', () => {
    const candidate = {
      floorSpot: { x: 0.01, y: 0.5 },
      surfaceArea: 8,
    };
    const result = standFitsInFloorPlan(CARREFOUR_FLOOR_PLAN, candidate, []);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('OUT_OF_BOUNDS');
      expect(result.message).toContain('limites autorisées');
    }
  });

  it('rejects candidate when overlapping an existing stand', () => {
    const existingStands = [
      { id: 'st-1', name: 'Stand 1', floorSpot: { x: 0.5, y: 0.5 }, surfaceArea: 10 },
    ];
    const candidate = {
      floorSpot: { x: 0.51, y: 0.5 },
      surfaceArea: 8,
    };
    const result = standFitsInFloorPlan(CARREFOUR_FLOOR_PLAN, candidate, existingStands);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('OVERLAP');
      expect(result.message).toContain('chevauche');
    }
  });

  it('allows checking a candidate against itself during update', () => {
    const existingStands = [
      { id: 'st-1', name: 'Stand 1', floorSpot: { x: 0.5, y: 0.5 }, surfaceArea: 10 },
    ];
    const candidate = {
      id: 'st-1',
      floorSpot: { x: 0.5, y: 0.5 },
      surfaceArea: 10,
    };
    const result = standFitsInFloorPlan(CARREFOUR_FLOOR_PLAN, candidate, existingStands);
    expect(result.ok).toBe(true);
  });
});
