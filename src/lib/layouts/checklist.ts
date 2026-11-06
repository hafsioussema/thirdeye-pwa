import type { LayoutObject, StoreLayout } from './schema';
import type { ImportedPlan } from './offline';
import { layoutWarnings, placementSignature } from './geometry';

export interface CommercialSpace { id: string; status: string; surfaceArea: number }
export interface CommercialOffer { spaceId: string; isPublished: boolean; archivedAt?: string | null }
export type StandStatus = 'unlinked' | 'noOffer' | 'unpublished' | 'published';

/** Same tolerance the server enforces before publication. */
export function areaMatches(object: Pick<LayoutObject, 'width' | 'depth'>, surfaceArea: number) {
  return Math.abs(object.width * object.depth - surfaceArea) <= Math.max(0.05, surfaceArea * 0.01);
}

/** Bookable only when the space is active and has a published, non-archived offer (matches readPublishedLayout). */
export function standStatus(object: Pick<LayoutObject, 'linkedSpaceId'>, spaces: CommercialSpace[], offers: CommercialOffer[]): StandStatus {
  const space = spaces.find(s => s.id === object.linkedSpaceId);
  if (!space) return 'unlinked';
  const live = offers.filter(o => o.spaceId === space.id && !o.archivedAt);
  if (!live.length) return 'noOffer';
  return space.status === 'ACTIVE' && live.some(o => o.isPublished) ? 'published' : 'unpublished';
}

export interface PublishIssue { code: string; blocking: boolean; objectId?: string; field?: string }
const warningField: Record<string, string> = { bounds: 'object-x', polygon: 'object-width', unconfirmed: 'object-confirm', collision: 'object-x' };

/** Client view of the server publication rules; the server stays authoritative. */
export function publishIssues(layout: StoreLayout, context: { spaces: CommercialSpace[]; offers?: CommercialOffer[]; published?: StoreLayout | null; protectedSpaceIds?: string[] }): PublishIssue[] {
  const issues: PublishIssue[] = [];
  if (!layout.calibrated) issues.push({ code: 'calibration', blocking: true, field: 'layout-calibrated' });
  // Warnings are `code:<id>` or `code:<id>:<other id>`, and ids may contain colons (detections are `scan:<n>`), so match real ids.
  const ids = layout.objects.map(o => o.id).sort((a, b) => b.length - a.length);
  for (const warning of layoutWarnings(layout)) {
    const code = warning.slice(0, warning.indexOf(':')), rest = warning.slice(code.length + 1);
    const objectId = ids.find(id => rest === id || rest.startsWith(`${id}:`)) ?? rest;
    issues.push({ code, blocking: true, objectId, field: warningField[code] });
  }
  for (const o of layout.objects) {
    if (o.type !== 'stand') continue;
    const space = o.linkedSpaceId ? context.spaces.find(s => s.id === o.linkedSpaceId) : undefined;
    if (o.linkedSpaceId && !space) issues.push({ code: 'missingSpace', blocking: true, objectId: o.id, field: 'linked-space' });
    else if (space && !areaMatches(o, space.surfaceArea)) issues.push({ code: 'area', blocking: true, objectId: o.id, field: 'object-width' });
    if (context.offers && (!o.linkedSpaceId || space)) {
      const status = standStatus(o, context.spaces, context.offers);
      if (status !== 'published') issues.push({ code: `stand${status[0].toUpperCase()}${status.slice(1)}`, blocking: false, objectId: o.id, field: 'linked-space' });
    }
  }
  for (const id of context.protectedSpaceIds ?? []) {
    if (!context.published || placementSignature(context.published, id) !== placementSignature(layout, id)) {
      issues.push({ code: 'reserved', blocking: true, objectId: layout.objects.find(o => o.linkedSpaceId === id)?.id, field: 'object-x' });
    }
  }
  return issues;
}

/** Local reference library edits; the active blueprint follows its asset (matched by image data). */
export function renameImport(plans: ImportedPlan[], layout: StoreLayout, id: string, name: string) {
  const plan = plans.find(p => p.id === id);
  const clean = name.trim().slice(0, 180);
  if (!plan || !clean) return { plans, layout };
  const inUse = layout.blueprint?.data === plan.blueprint.data;
  return {
    plans: plans.map(p => p.id === id ? { ...p, blueprint: { ...p.blueprint, name: clean } } : p),
    layout: inUse ? { ...layout, blueprint: { ...layout.blueprint!, name: clean } } : layout,
  };
}
export function removeImport(plans: ImportedPlan[], layout: StoreLayout, id: string): { plans: ImportedPlan[]; layout: StoreLayout } {
  const plan = plans.find(p => p.id === id);
  if (!plan) return { plans, layout };
  const { blueprint, ...rest } = layout;
  return { plans: plans.filter(p => p.id !== id), layout: blueprint?.data === plan.blueprint.data ? rest : layout };
}
