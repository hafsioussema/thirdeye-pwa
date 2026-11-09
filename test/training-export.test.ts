import { describe, expect, it } from 'vitest';
import { trainingExport, viewRegion } from '@/lib/layouts/training-export';
import { emptyLayout, makeObject, type StoreLayout } from '@/lib/layouts/schema';

const blueprint = { name: 'plan.png', data: 'data:image/png;base64,AA==', pixelWidth: 1, pixelHeight: 1 };
const layout = (objects: StoreLayout['objects']): StoreLayout => ({ ...emptyLayout(), blueprint, objects });

describe('training export', () => {
  it('keeps confirmed elements of labelled types inside the region, with geometry only', () => {
    const data = trainingExport(layout([
      { ...makeObject('shelf', 'a', 'Rayon', -5, 0), width: 4 },
      { ...makeObject('freezer', 'b', 'Bac', -8, -3) },
      { ...makeObject('shelf', 'c', 'Loin', 10, 0) },
      { ...makeObject('display', 'd', 'Écran', -2, 2) },
      { ...makeObject('checkout', 'e', 'Caisse', -3, 3), provenance: 'detected' },
    ]), { x0: -16, z0: -11, x1: 0, z1: 11 });
    expect(data.version).toBe(1);
    expect(data.image).toBe(blueprint.data);
    expect(data.floor).toEqual({ width: 32, depth: 22 });
    expect(data.objects.map(o => o.type)).toEqual(['shelf', 'freezer']);
    expect(Object.keys(data.objects[0]).sort()).toEqual(['depth', 'rotation', 'type', 'width', 'x', 'z']);
  });
  it('refuses a plan without a reference image', () => {
    expect(() => trainingExport({ ...emptyLayout(), objects: [] }, { x0: 0, z0: 0, x1: 1, z1: 1 })).toThrow();
  });
  it('uses the visible part of the floor as region', () => {
    expect(viewRegion(layout([]), { x: 0, z: 0 }, 1)).toEqual({ x0: -16, z0: -11, x1: 16, z1: 11 });
    expect(viewRegion(layout([]), { x: 8, z: 0 }, 4)).toEqual({ x0: 3.5, z0: -3.25, x1: 12.5, z1: 3.25 });
  });
});
