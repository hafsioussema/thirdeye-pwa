import { describe, expect, it } from 'vitest';
import { sanitizeSnapshot, snapshotSchema, type PlanSnapshot } from '@/lib/layouts/offline';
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
