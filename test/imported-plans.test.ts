import { describe, expect, it } from 'vitest';
import { sanitizeSnapshot, snapshotSchema, type PlanSnapshot } from '@/lib/layouts/offline';
import { fitToPlan } from '@/lib/layouts/blueprint';
import { emptyLayout } from '@/lib/layouts/schema';

const blueprint = { name: 'private.pdf', data: 'data:image/png;base64,AA==', pixelWidth: 1, pixelHeight: 1, sourceFormat: 'pdf' as const, sourcePdf: 'data:application/pdf;base64,JVBERg==', page: 1 };
const draft: PlanSnapshot = { key: 'owner:draft:store', accountId: 'owner', storeId: 'store', name: 'Store', kind: 'draft', at: '2026-11-02T08:00:00.000Z', layout: { ...emptyLayout(), blueprint }, spaces: [], zones: [], revision: 0, saved: '', imports: [{ id: 'asset', blueprint }] };

describe('Private imported plan libraries', () => {
  it('retains the library in private device drafts and accepts older snapshots', () => {
    expect(sanitizeSnapshot(draft).imports).toEqual(draft.imports);
    const { imports: _imports, ...legacy } = draft;
    void _imports;
    expect(snapshotSchema.safeParse(legacy).success).toBe(true);
  });
  it('excludes all imported source documents from company snapshots', () => {
    const published = sanitizeSnapshot({ ...draft, kind: 'published', key: 'owner:published:store' });
    expect(published.imports).toBeUndefined();
    expect(published.layout.blueprint).toBeUndefined();
    expect(JSON.stringify(published)).not.toContain('private.pdf');
  });
});

describe('Placing a plan keeps its proportions', () => {
  it('keeps the store width and takes the depth from the image', () => {
    expect(fitToPlan({ width: 32, depth: 22 }, { pixelWidth: 2000, pixelHeight: 2800 })).toEqual({ width: 32, depth: 44.8 });
    expect(fitToPlan({ width: 32, depth: 22 }, { pixelWidth: 640, pixelHeight: 440 })).toEqual({ width: 32, depth: 22 });
  });
  it('stays within the layout limits of 10 to 200 m', () => {
    expect(fitToPlan({ width: 150, depth: 40 }, { pixelWidth: 1000, pixelHeight: 2000 })).toEqual({ width: 100, depth: 200 });
    expect(fitToPlan({ width: 32, depth: 22 }, { pixelWidth: 4000, pixelHeight: 500 })).toEqual({ width: 80, depth: 10 });
    expect(fitToPlan({ width: 32, depth: 22 }, { pixelWidth: 10000, pixelHeight: 100 })).toEqual({ width: 200, depth: 10 });
    expect(fitToPlan({ width: 32, depth: 22 }, { pixelWidth: 0, pixelHeight: 100 })).toEqual({ width: 32, depth: 22 });
  });
});
