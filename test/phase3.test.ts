import { describe, expect, it } from 'vitest';
import { areaMatches, publishIssues, removeImport, renameImport, standStatus } from '@/lib/layouts/checklist';
import { matchesSearch, objectCategories } from '@/lib/layouts/object-parts';
import { emptyLayout, makeObject, objectTypes, type StoreLayout } from '@/lib/layouts/schema';
import { layoutWarnings } from '@/lib/layouts/geometry';
import type { ImportedPlan } from '@/lib/layouts/offline';

const spaceId = 'a'.repeat(24), otherId = 'b'.repeat(24);
const stand = { ...makeObject('stand', 's1', 'Stand'), width: 3, depth: 2, linkedSpaceId: spaceId };
const space = { id: spaceId, status: 'ACTIVE', surfaceArea: 6 };
const layout = (patch: Partial<StoreLayout> = {}): StoreLayout => ({ ...emptyLayout(), calibrated: true, objects: [stand], ...patch });

describe('Stand to space to offer status', () => {
  it('resolves each commercial state from real records', () => {
    expect(standStatus({}, [space], [])).toBe('unlinked');
    expect(standStatus({ linkedSpaceId: otherId }, [space], [])).toBe('unlinked');
    expect(standStatus(stand, [space], [])).toBe('noOffer');
    expect(standStatus(stand, [space], [{ spaceId, isPublished: false }])).toBe('unpublished');
    expect(standStatus(stand, [space], [{ spaceId, isPublished: true }])).toBe('published');
  });
  it('never reports archived offers or inactive spaces as bookable', () => {
    expect(standStatus(stand, [space], [{ spaceId, isPublished: true, archivedAt: '2026-01-01' }])).toBe('noOffer');
    expect(standStatus(stand, [{ ...space, status: 'INACTIVE' }], [{ spaceId, isPublished: true }])).toBe('unpublished');
    expect(standStatus(stand, [{ ...space, status: 'MAINTENANCE' }], [{ spaceId, isPublished: true }])).toBe('unpublished');
  });
});

describe('Publishing checklist', () => {
  it('is empty for a valid, bookable layout', () => {
    expect(publishIssues(layout(), { spaces: [space], offers: [{ spaceId, isPublished: true }] })).toEqual([]);
  });
  it('reports blocking issues with the object and field to fix', () => {
    const issues = publishIssues(layout({ calibrated: false, objects: [{ ...stand, width: 4 }] }), { spaces: [space] });
    expect(issues).toContainEqual({ code: 'calibration', blocking: true, field: 'layout-calibrated' });
    expect(issues).toContainEqual({ code: 'area', blocking: true, objectId: 's1', field: 'object-width' });
    expect(publishIssues(layout(), { spaces: [] })).toContainEqual({ code: 'missingSpace', blocking: true, objectId: 's1', field: 'linked-space' });
  });
  it('mirrors every geometry warning the server rejects', () => {
    const outside = { ...makeObject('shelf', 'out', 'Out'), x: 100 };
    const draft = layout({ objects: [stand, outside, { ...makeObject('wall', 'w', 'Mur'), x: stand.x }] });
    const codes = publishIssues(draft, { spaces: [space] }).filter(i => i.blocking).map(i => `${i.code}:${i.objectId}`);
    for (const warning of layoutWarnings(draft)) expect(codes).toContain(warning.split(':').slice(0, 2).join(':'));
  });
  it('points detected objects (ids with a colon) at the right object', () => {
    const scan1 = { ...makeObject('shelf', 'scan:1', 'Rayonnage 1'), provenance: 'detected' as const, x: 5 };
    const scan12 = { ...makeObject('stand', 'scan:12', 'Stand 12'), provenance: 'detected' as const, x: 5.5 };
    const issues = publishIssues(layout({ objects: [stand, scan1, scan12] }), { spaces: [space] });
    expect(issues).toContainEqual({ code: 'unconfirmed', blocking: true, objectId: 'scan:1', field: 'object-confirm' });
    expect(issues).toContainEqual({ code: 'unconfirmed', blocking: true, objectId: 'scan:12', field: 'object-confirm' });
    expect(issues).toContainEqual({ code: 'collision', blocking: true, objectId: 'scan:12', field: 'object-x' });
    expect(issues.every(i => !i.objectId || i.objectId.startsWith('scan:') || i.objectId === 's1')).toBe(true);
  });
  it('keeps unbookable stands as non-blocking warnings', () => {
    const issues = publishIssues(layout({ objects: [stand, { ...makeObject('stand', 's2', 'Libre'), x: 8 }] }), { spaces: [space], offers: [] });
    expect(issues.map(i => [i.code, i.blocking])).toEqual([['standNoOffer', false], ['standUnlinked', false]]);
  });
  it('blocks moving a reserved space and clears once restored', () => {
    const published = layout();
    expect(publishIssues(layout({ objects: [{ ...stand, x: 2 }] }), { spaces: [space], published, protectedSpaceIds: [spaceId] })).toContainEqual({ code: 'reserved', blocking: true, objectId: 's1', field: 'object-x' });
    expect(publishIssues(layout(), { spaces: [space], published, protectedSpaceIds: [spaceId] })).toEqual([]);
    expect(publishIssues(layout(), { spaces: [space], published: null, protectedSpaceIds: [spaceId] }).some(i => i.code === 'reserved')).toBe(true);
  });
  it('shares the server area tolerance', () => {
    expect(areaMatches({ width: 3, depth: 2 }, 6.04)).toBe(true);
    expect(areaMatches({ width: 3, depth: 2 }, 6.2)).toBe(false);
  });
});

describe('Object library', () => {
  it('places every placeable type in exactly one category', () => {
    const listed = objectCategories.flatMap(c => [...c.types]);
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed].sort()).toEqual(objectTypes.filter(type => type !== 'zone').sort());
  });
  it('searches names without case or accents', () => {
    expect(matchesSearch('refrige', 'Réfrigérateur')).toBe(true);
    expect(matchesSearch('CAISSE', 'Caisse')).toBe(true);
    expect(matchesSearch('pilier', 'Caisse', 'Poste d’encaissement')).toBe(false);
    expect(matchesSearch('  ', 'Tout')).toBe(true);
  });
});

describe('Blueprint asset library', () => {
  const bp = (name: string, data: string) => ({ name, data: `data:image/png;base64,${data}`, pixelWidth: 1, pixelHeight: 1 });
  const plans: ImportedPlan[] = [{ id: 'a', blueprint: bp('rdc.png', 'AA==') }, { id: 'b', blueprint: bp('etage.png', 'AQ==') }];
  it('renames an asset and the active reference it backs', () => {
    const active = layout({ blueprint: plans[0].blueprint });
    const next = renameImport(plans, active, 'a', '  Rez-de-chaussée ');
    expect(next.plans[0].blueprint.name).toBe('Rez-de-chaussée');
    expect(next.layout.blueprint?.name).toBe('Rez-de-chaussée');
    expect(renameImport(plans, active, 'b', 'Étage').layout).toBe(active);
    expect(renameImport(plans, active, 'a', '   ').plans).toBe(plans);
  });
  it('removes unused assets without touching the plan and detaches an active one', () => {
    const active = layout({ blueprint: plans[0].blueprint });
    const unused = removeImport(plans, active, 'b');
    expect(unused.plans.map(p => p.id)).toEqual(['a']);
    expect(unused.layout).toBe(active);
    const detached = removeImport(plans, active, 'a');
    expect(detached.plans.map(p => p.id)).toEqual(['b']);
    expect(detached.layout.blueprint).toBeUndefined();
    expect(detached.layout.objects).toEqual(active.objects);
  });
});
