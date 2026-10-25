import { describe, expect, it } from 'vitest';
import { emptyLayout, layoutSchema, makeObject } from '@/lib/layouts/schema';
import { wallSegments, alignToWall, validPolygon, calibrateDistance, corners, editHistory, layoutWarnings, overlaps, placementSignature, publicLayout, redo, undo } from '@/lib/layouts/geometry';

describe('Digital twin geometry and snapshots', () => {
  it('serializes and restores a scene without losing geometry or stable links', () => {
    const layout = { ...emptyLayout(), objects: [{ ...makeObject('stand', 'stand-1', 'Stand'), linkedSpaceId: 'a'.repeat(24), rotation: Math.PI / 2 }] };
    expect(layoutSchema.parse(JSON.parse(JSON.stringify(layout)))).toEqual(layout);
  });
  it('rejects duplicate identifiers, cross-type links, and unbounded geometry', () => {
    const object = makeObject('wall', 'wall', 'Wall');
    expect(layoutSchema.safeParse({ ...emptyLayout(), objects: [object, object] }).success).toBe(false);
    expect(layoutSchema.safeParse({ ...emptyLayout(), objects: [{ ...object, linkedSpaceId: 'a'.repeat(24) }] }).success).toBe(false);
    expect(layoutSchema.safeParse({ ...emptyLayout(), objects: [{ ...object, width: Infinity }] }).success).toBe(false);
  });
  it('uses rotated rectangles for collision detection rather than only centers', () => {
    const a = { ...makeObject('wall', 'a', 'A'), width: 6, depth: 0.2, rotation: Math.PI / 4 };
    const b = { ...makeObject('stand', 'b', 'B'), x: 2, z: -2, width: 1, depth: 1 };
    expect(overlaps(a, b)).toBe(true);
    expect(overlaps(a, { ...b, z: 3 })).toBe(false);
    expect(corners(a)).toHaveLength(4);
  });
  it('warns about bounds, restricted circulation and unconfirmed detections', () => {
    const stand = makeObject('stand', 's', 'Stand');
    const entrance = makeObject('entrance', 'e', 'Entrance');
    const outside = { ...makeObject('shelf', 'o', 'Outside'), x: 50, provenance: 'detected' as const };
    const warnings = layoutWarnings({ ...emptyLayout(), objects: [stand, entrance, outside] });
    expect(warnings).toContain('collision:s:e');
    expect(warnings).toContain('bounds:o');
    expect(warnings).toContain('unconfirmed:o');
  });
  it('calibrates known distances and rejects degenerate measurements', () => {
    expect(calibrateDistance(200, 10)).toBe(0.05);
    expect(() => calibrateDistance(0, 10)).toThrow();
    expect(() => calibrateDistance(100, NaN)).toThrow();
  });
  it('undoes, redoes, and discards redo after a new edit', () => {
    let history = { past: [] as number[], present: 0, future: [] as number[] };
    history = editHistory(history, 1); history = editHistory(history, 2);
    expect(undo(history).present).toBe(1);
    expect(redo(undo(history)).present).toBe(2);
    expect(editHistory(undo(history), 3).future).toEqual([]);
  });
  it('removes blueprints, internal areas and invisible objects from company snapshots', () => {
    const layout = { ...emptyLayout(), blueprint: { name: 'private.png', data: 'data:image/png;base64,YQ==', pixelWidth: 1, pixelHeight: 1 }, objects: [makeObject('restricted', 'r', 'Internal'), { ...makeObject('wall', 'w', 'Hidden'), visible: false }, makeObject('stand', 's', 'Public')] };
    const visible = publicLayout(layout);
    expect(visible.blueprint).toBeUndefined();
    expect(visible.objects.map(o => o.id)).toEqual(['s']);
    expect(layout.objects).toHaveLength(3);
  });
  it('includes floor-scale and visibility changes in reserved-space reconciliation', () => {
    const layout = { ...emptyLayout(), objects: [{ ...makeObject('stand', 's', 'Space'), linkedSpaceId: 'a'.repeat(24) }] };
    expect(placementSignature(layout, 'a'.repeat(24))).not.toBe(placementSignature({ ...layout, width: 50 }, 'a'.repeat(24)));
    expect(placementSignature(layout, 'a'.repeat(24))).not.toBe(placementSignature({ ...layout, objects: [] }, 'a'.repeat(24)));
  });
});


describe('Editable floor regions and wall alignment', () => {
  it('rejects crossed or zero-area polygons while accepting a concave region', () => {
    expect(validPolygon([{ x: 0, z: 0 }, { x: 3, z: 3 }, { x: 0, z: 3 }, { x: 3, z: 0 }])).toBe(false);
    expect(validPolygon([{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 2, z: 0 }])).toBe(false);
    expect(validPolygon([{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 1, z: 1 }, { x: 0, z: 3 }])).toBe(true);
  });
  it('aligns a fixture against a rotated wall without overlapping it', () => {
    const wall = { ...makeObject('wall', 'w', 'Wall'), rotation: Math.PI / 4 };
    const fixture = { ...makeObject('desk', 'd', 'Desk'), z: 2 };
    const aligned = alignToWall(fixture, wall);
    expect(aligned.rotation).toBe(wall.rotation);
    expect(overlaps(aligned, wall)).toBe(false);
    expect(aligned.id).toBe(fixture.id);
  });
});


it('extrudes an opening without sealing the doorway with a wall mesh', () => {
  const wall = { ...makeObject('wall', 'w', 'Wall'), width: 10, height: 4 };
  const door = { ...makeObject('entrance', 'e', 'Door'), width: 2, height: 2.3 };
  const parts = wallSegments(wall, [door]);
  expect(parts).toHaveLength(3);
  expect(parts.reduce((area, part) => area + part.width * part.height, 0)).toBeCloseTo(40 - 2 * 2.3);
  const lintel = parts.find(part => part.x === 0)!;
  expect(lintel.y - lintel.height / 2).toBeCloseTo(2.3);
});
