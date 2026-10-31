import { describe, expect, it } from 'vitest';
import { type LoadItem, type Placement, planLoad } from './load-plan';
import { CATEGORY_LOAD, type LoadSpec } from './sizes';
import { VEHICLES } from './vehicles';

const item = (code: string, stop: number, load: Partial<LoadSpec> & Pick<LoadSpec, 'l' | 'w' | 'h'>): LoadItem => ({
  code, name: code, category: 'other', stop, load: { upright: false, top: true, ...load },
});
const of = (code: string, stop: number, category: LoadItem['category']): LoadItem => ({ code, name: code, category, stop, load: CATEGORY_LOAD[category] });
const cut = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
const collide = (a: Placement, b: Placement) => cut(a.x, a.x + a.dx, b.x, b.x + b.dx) > 0 && cut(a.y, a.y + a.dy, b.y, b.y + b.dy) > 0 && cut(a.z, a.z + a.dz, b.z, b.z + b.dz) > 0;

describe('planLoad', () => {
  // A real run: two stores' worth of stand equipment in a Master L2H2.
  const master = VEHICLES.find((v) => v.id === 'master-l2h2')!.cargo;
  const run = [
    ...['K1', 'K2'].map((c) => of(c, 1, 'kiosk')), of('F1', 1, 'fridge'), ...['R1', 'R2', 'R3', 'R4'].map((c) => of(c, 1, 'rollup')),
    of('S1', 2, 'screen'), of('C1', 2, 'counter'), ...['T1', 'T2', 'T3'].map((c) => of(c, 2, 'tablet')), ...['B1', 'B2'].map((c) => of(c, 2, 'furniture')),
  ];
  const plan = planLoad(master, run);

  it('places every piece inside the van, none through another', () => {
    expect(plan.unplaced).toEqual([]);
    expect(plan.placements.map((p) => p.step)).toEqual(run.map((_, i) => i + 1));
    for (const p of plan.placements) {
      expect(p.x >= 0 && p.y >= 0 && p.z >= 0).toBe(true);
      expect(p.x + p.dx <= master.l && p.y + p.dy <= master.w && p.z + p.dz <= master.h).toBe(true);
    }
    for (const a of plan.placements) for (const b of plan.placements) if (a !== b) expect(collide(a, b)).toBe(false);
  });

  it('keeps upright pieces standing and puts nothing on fridges, kiosks or screens', () => {
    for (const p of plan.placements) {
      if (p.load.upright) expect(p.dz).toBe(p.load.h);
      if (p.load.top) continue;
      const on = plan.placements.filter((q) => q.z === p.z + p.dz && cut(q.x, q.x + q.dx, p.x, p.x + p.dx) > 0 && cut(q.y, q.y + q.dy, p.y, p.y + p.dy) > 0);
      expect(on).toEqual([]);
    }
  });

  it('loads the last stop first, so the first stop is by the doors and never behind it', () => {
    expect(plan.placements.slice(0, 7).every((p) => p.stop === 2)).toBe(true);
    for (const a of plan.placements.filter((p) => p.stop === 1)) {
      const behind = plan.placements.filter((b) => b.stop === 2 && b.x >= a.x + a.dx && cut(a.y, a.y + a.dy, b.y, b.y + b.dy) > 0 && cut(a.z, a.z + a.dz, b.z, b.z + b.dz) > 0);
      expect(behind).toEqual([]);
    }
  });

  it('says what does not fit, and how full the van is', () => {
    const box = { l: 100, w: 100, h: 100 };
    const exact = planLoad(box, [item('A', 1, { l: 50, w: 100, h: 100 }), item('B', 1, { l: 50, w: 100, h: 100 })]);
    expect(exact).toMatchObject({ fillPct: 100, floorPct: 100, unplaced: [] });
    const tooMuch = planLoad(box, [item('A', 1, { l: 60, w: 100, h: 100 }), item('B', 1, { l: 60, w: 100, h: 100 })]);
    expect(tooMuch.unplaced.map((i) => i.code)).toEqual(['B']);
    expect(tooMuch.fillPct).toBe(60);
    // A fridge never lies down, even when that would be the only way in.
    expect(planLoad({ l: 200, w: 100, h: 120 }, [of('F', 1, 'fridge')]).unplaced).toHaveLength(1);
    // A roll-up bag may lie down to get in.
    expect(planLoad({ l: 100, w: 100, h: 40 }, [item('R', 1, { l: 15, w: 15, h: 90 })]).placements[0].dz).toBe(15);
  });

  it('loads a return the other way round: the first pick-up against the cab', () => {
    const back = planLoad(master, run, 'return');
    expect(back.unplaced).toEqual([]);
    expect(back.placements.slice(0, 7).every((p) => p.stop === 1)).toBe(true);
    for (const a of back.placements) for (const b of back.placements) if (a !== b) expect(collide(a, b)).toBe(false);
  });

  it('stacks only on enough support', () => {
    const plan2 = planLoad({ l: 100, w: 100, h: 100 }, [item('BIG', 1, { l: 100, w: 100, h: 50 }), item('SMALL', 1, { l: 40, w: 40, h: 40 })]);
    expect(plan2.placements.find((p) => p.code === 'SMALL')).toMatchObject({ z: 50 });
    // A 10 cm ledge (loaded first: it goes to a later stop) cannot hold a 100 cm box.
    const ledge = planLoad({ l: 100, w: 100, h: 100 }, [item('L', 2, { l: 10, w: 100, h: 50, upright: true }), item('X', 1, { l: 100, w: 100, h: 40, upright: true })]);
    expect(ledge.unplaced.map((i) => i.code)).toEqual(['X']);
  });
});
