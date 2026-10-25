import { describe, expect, it } from 'vitest';
import {
  estimateFloorPlanFromSketch,
  recalibrateFloorPlan,
  DEFAULT_SKETCH_CALIBRATION,
} from '@/lib/spaces/sketch-to-plan';
import { validateFloorPlan } from '@/lib/spaces/floor-plan';

describe('Sketch to 3D FloorPlan estimation (Phase D)', () => {
  it('generates a valid, schema-compliant FloorPlan with default calibration', () => {
    const result = estimateFloorPlanFromSketch();
    expect(result.plan).toBeDefined();
    expect(result.plan.widthM).toBe(DEFAULT_SKETCH_CALIBRATION.widthM);
    expect(result.plan.depthM).toBe(DEFAULT_SKETCH_CALIBRATION.depthM);
    expect(result.plan.heightM).toBe(DEFAULT_SKETCH_CALIBRATION.heightM);

    const validation = validateFloorPlan(result.plan);
    expect(validation.ok).toBe(true);
    expect(result.plan.walls.length).toBeGreaterThanOrEqual(4);
    expect(result.plan.columns.length).toBeGreaterThanOrEqual(2);
    expect(result.plan.entrances.length).toBeGreaterThanOrEqual(1);
    expect(result.recommendations.length).toBe(4);
  });

  it('adjusts room dimensions to match image aspect ratio for panoramic sketch', () => {
    // 16:9 panoramic photo of a wide sketch
    const result = estimateFloorPlanFromSketch({
      imageWidth: 1600,
      imageHeight: 900,
    });

    expect(result.plan.widthM / result.plan.depthM).toBeGreaterThanOrEqual(1.3);
    const validation = validateFloorPlan(result.plan);
    expect(validation.ok).toBe(true);
  });

  it('adjusts room dimensions to match image aspect ratio for portrait sketch', () => {
    // Portrait photo (e.g. 3:4 from smartphone camera)
    const result = estimateFloorPlanFromSketch({
      imageWidth: 900,
      imageHeight: 1600,
    });

    expect(result.plan.depthM).toBeGreaterThanOrEqual(result.plan.widthM);
    const validation = validateFloorPlan(result.plan);
    expect(validation.ok).toBe(true);
  });

  it('respects user manual scale calibration', () => {
    const customCal = {
      widthM: 48,
      depthM: 32,
      heightM: 6.5,
      theme: 'warm' as const,
    };

    const result = estimateFloorPlanFromSketch({
      calibration: customCal,
      fileName: 'magasin_marsa.jpg',
    });

    expect(result.plan.widthM).toBe(48);
    expect(result.plan.depthM).toBe(32);
    expect(result.plan.heightM).toBe(6.5);
    expect(result.plan.theme).toBe('warm');
    expect(result.detectedFeatures.estimatedSurfaceM2).toBe(48 * 32);

    const validation = validateFloorPlan(result.plan);
    expect(validation.ok).toBe(true);
  });

  it('recalibrates an existing plan preserving validity', () => {
    const initial = estimateFloorPlanFromSketch().plan;
    const recalibrated = recalibrateFloorPlan(initial, {
      widthM: 40,
      depthM: 28,
      heightM: 6,
    });

    expect(recalibrated.widthM).toBe(40);
    expect(recalibrated.depthM).toBe(28);
    expect(recalibrated.heightM).toBe(6);

    const validation = validateFloorPlan(recalibrated);
    expect(validation.ok).toBe(true);
  });

  it('produces stand recommendations with floorSpot normalized within [0.1, 0.9]', () => {
    const result = estimateFloorPlanFromSketch();
    for (const rec of result.recommendations) {
      expect(rec.floorSpot.x).toBeGreaterThanOrEqual(0.1);
      expect(rec.floorSpot.x).toBeLessThanOrEqual(0.9);
      expect(rec.floorSpot.y).toBeGreaterThanOrEqual(0.1);
      expect(rec.floorSpot.y).toBeLessThanOrEqual(0.9);
      expect(rec.surfaceArea).toBeGreaterThanOrEqual(4);
      expect(rec.agentCapacity).toBeGreaterThanOrEqual(1);
    }
  });
});
