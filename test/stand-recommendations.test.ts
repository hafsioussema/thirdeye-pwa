import { describe, expect, it } from 'vitest';
import { recommendStands, standFits } from '@/lib/layouts/stand-recommendations';
import { layoutWarnings, overlaps } from '@/lib/layouts/geometry';
import { emptyLayout, makeObject, type StoreLayout } from '@/lib/layouts/schema';

function store(): StoreLayout {
  return { ...emptyLayout(), calibrated: true, objects: [
    { ...makeObject('entrance', 'door', 'Entrée', 0, -10.5), width: 3 },
    { ...makeObject('aisle', 'aisle', 'Allée', 0, 0), width: 20, depth: 3 },
    { ...makeObject('shelf', 'shelf-a', 'Rayon A', -8, 4), width: 6, depth: 1 },
    { ...makeObject('checkout', 'till', 'Caisse', 8, -7), provenance: 'detected' },
    { ...makeObject('restricted', 'stock', 'Réserve', 12, 8), width: 6, depth: 5 },
    { ...makeObject('stand', 'old', 'Stand existant', -12, -6) },
  ] };
}
const asStand = (s: { x: number; z: number; width: number; depth: number; rotation: number }, id = 'candidate') => ({ ...makeObject('stand', id, id, s.x, s.z), width: s.width, depth: s.depth, rotation: s.rotation });

describe('standFits', () => {
  it('agrees with the publish rules for warnings about the candidate only', () => {
    const layout = store();
    for (let x = -15; x <= 15; x += 1.5) for (let z = -10; z <= 10; z += 1.5) for (const rotation of [0, Math.PI / 2]) {
      const c = asStand({ x, z, width: 3, depth: 2, rotation });
      const involved = layoutWarnings({ ...layout, objects: [...layout.objects, c] }).some(w => w.split(':').includes('candidate'));
      expect(standFits(c, layout), `${x},${z},${rotation}`).toBe(!involved);
    }
  });
});

describe('recommendStands', () => {
  it('only suggests spots that fit and never touches restricted areas', () => {
    const layout = store(), stock = layout.objects.find(o => o.id === 'stock')!;
    const suggestions = recommendStands(layout);
    expect(suggestions.length).toBe(5);
    for (const s of suggestions) {
      expect(standFits(asStand(s), layout)).toBe(true);
      expect(overlaps(asStand(s), stock)).toBe(false);
    }
  });
  it('prefers spots near the entrance and explains why', () => {
    const [best] = recommendStands(store());
    expect(best.z).toBeLessThan(0);
    expect(best.reasons).toContain('entrance');
  });
  it('spreads suggestions apart, respects count and is deterministic', () => {
    const a = recommendStands(store(), { count: 3 }), b = recommendStands(store(), { count: 3 });
    expect(a).toHaveLength(3);
    expect(a).toEqual(b);
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) expect(Math.hypot(a[i].x - a[j].x, a[i].z - a[j].z)).toBeGreaterThanOrEqual(4);
  });
  it('works on an empty plan and returns nothing when there is no room', () => {
    expect(recommendStands({ ...emptyLayout(), objects: [] }).every(s => s.reasons.includes('open'))).toBe(true);
    expect(recommendStands({ ...emptyLayout(), objects: [{ ...makeObject('shelf', 'all', 'Plein', 0, 0), width: 32, depth: 22 }] })).toEqual([]);
  });
});

it('stays fast on a 300-object layout', () => {
  const objects = Array.from({ length: 300 }, (_, i) => makeObject('shelf', `s${i}`, `S${i}`, (i % 20) * 1.5 - 14, Math.floor(i / 20) * 1.4 - 10));
  const start = performance.now();
  recommendStands({ ...emptyLayout(), objects });
  expect(performance.now() - start).toBeLessThan(2000);
});
