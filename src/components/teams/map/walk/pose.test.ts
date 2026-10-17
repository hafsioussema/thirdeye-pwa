import { describe, expect, it } from 'vitest';
import { animating, GREETING, LOOK_RANGE, lookYaw, pose, PRESENT, WAVE } from './pose';

describe('lookYaw', () => {
  it('turns towards someone in front, up to a natural limit, and not when they are far or behind', () => {
    expect(lookYaw(0, 3)).toBeCloseTo(0, 6);
    expect(lookYaw(3, 3)).toBeCloseTo(Math.PI / 4, 6); // to the promoter's left
    expect(lookYaw(-3, 3)).toBeCloseTo(-Math.PI / 4, 6);
    expect(Math.abs(lookYaw(5, 0.5))).toBeLessThanOrEqual(1.05);
    expect(lookYaw(0, LOOK_RANGE + 1)).toBe(0);
    expect(lookYaw(1, -3)).toBe(0);
  });
});

describe('pose', () => {
  it('breathes and shifts weight while waiting, arms relaxed at the sides', () => {
    const a = pose(0, 0, 0, null, false);
    const b = pose(1, 0, 0, null, false);
    expect(a.chest).not.toBeCloseTo(b.chest, 4);
    expect(Math.abs(a.right.z)).toBeLessThan(0.2);
    expect(a.left.z).toBeGreaterThan(0); // the left arm hangs on the left side
  });

  it('turns head and shoulders together to face you', () => {
    const p = pose(0, 0, 0.8, null, false);
    expect(p.headYaw + p.torsoYaw).toBeCloseTo(0.8, 6);
    expect(Math.abs(p.headYaw)).toBeGreaterThan(Math.abs(p.torsoYaw));
  });

  it('waves when the round arrives, then shows the products, then goes back to rest', () => {
    const waving = pose(1, 0, 0, 1, false);
    expect(waving.right.z).toBeLessThan(-2); // right arm raised
    const presenting = pose(1, 0, 0, WAVE + PRESENT - 0.2, false);
    expect(presenting.right.x).toBeLessThan(-0.9); // hand forwards, towards the counter
    const rest = pose(1, 0, 0, GREETING, false);
    expect(Math.abs(rest.right.z)).toBeLessThan(0.2);
    expect(animating(1, false)).toBe(true);
    expect(animating(GREETING + 0.1, false)).toBe(false);
  });

  it('keeps still with reduced motion: no breathing, no wave, the head still faces you', () => {
    const a = pose(0, 0, 0.5, 1, true);
    const b = pose(2.3, 1, 0.5, 1, true);
    expect(a.chest).toBe(1);
    expect(b.chest).toBe(1);
    expect(Math.abs(a.right.z)).toBeLessThan(0.2);
    expect(a.headYaw + a.torsoYaw).toBeCloseTo(0.5, 6);
    expect(animating(1, true)).toBe(false);
  });
});
