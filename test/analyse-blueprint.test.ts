import { describe, expect, it, vi } from 'vitest';
import { analyseBlueprint } from '@/lib/layouts/analyse-blueprint';
import type { PlanAnalysis } from '@/lib/layouts/plan-analysis';

const floor = { width: 32, depth: 22 }, namer = () => 'x';
const pixels = (maxSide: number) => ({ width: maxSide, height: 1, data: new Uint8ClampedArray(maxSide * 4) });
const result = (n: number): PlanAnalysis => ({ objects: Array.from({ length: n }, () => ({ confidence: 1, object: {} as never })), summary: {} });

describe('analyseBlueprint', () => {
  it('uses the model when it works', async () => {
    const rules = vi.fn(() => result(9));
    const out = await analyseBlueprint('data:', floor, namer, { pixels: async (_u, s) => pixels(s), model: async p => result(p.width === 2048 ? 2 : 0), rules });
    expect(out.usedModel).toBe(true);
    expect(out.analysis.objects).toHaveLength(2);
    expect(rules).not.toHaveBeenCalled();
  });
  it('falls back to the rules at their own resolution when the model fails', async () => {
    const out = await analyseBlueprint('data:', floor, namer, { pixels: async (_u, s) => pixels(s), model: async () => { throw new Error('404'); }, rules: p => result(p.width === 1024 ? 5 : 0) });
    expect(out.usedModel).toBe(false);
    expect(out.analysis.objects).toHaveLength(5);
  });
  it('still reports an unreadable image', async () => {
    await expect(analyseBlueprint('data:', floor, namer, { pixels: async () => { throw new Error('bad'); }, model: async () => result(1), rules: () => result(1) })).rejects.toThrow('bad');
  });
});
