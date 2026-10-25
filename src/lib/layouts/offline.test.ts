import { describe, expect, it } from 'vitest';
import { emptyLayout, makeObject } from './schema';
import { sanitizeSnapshot, snapshotKey, type PlanSnapshot } from './offline';
const snapshot = (): PlanSnapshot => ({ key: snapshotKey('company', 'store', 'published'), accountId: 'company', storeId: 'store', name: 'Store', kind: 'published', at: new Date().toISOString(), layout: { ...emptyLayout(), objects: [
  { ...makeObject('stand', 'public', 'Public'), linkedSpaceId: '0123456789abcdef01234567', visibility: 'company' },
  { ...makeObject('desk', 'private', 'Private'), visibility: 'owner' },
], blueprint: { name: 'Private', data: 'data:image/png;base64,YQ==', pixelWidth: 1, pixelHeight: 1 } }, spaces: [], zones: [{ id: 'private', name: 'Private zone' }], saved: 'private content', revision: 2 });
describe('offline plan privacy', () => {
  it('removes private geometry, blueprint and owner metadata from published copies', () => {
    const result = sanitizeSnapshot(snapshot());
    expect(result.layout.blueprint).toBeUndefined();
    expect(result.layout.objects.map(o => o.id)).toEqual(['public']);
    expect(result.zones).toEqual([]);
    expect(result.saved).toBe('');
  });
  it('keeps draft geometry and its base revision for conflict detection', () => {
    const draft = { ...snapshot(), kind: 'draft' as const, key: snapshotKey('company', 'store', 'draft') };
    expect(sanitizeSnapshot(draft)).toEqual(draft);
  });
  it('rejects mismatched account keys and malformed geometry', () => {
    expect(() => sanitizeSnapshot({ ...snapshot(), accountId: 'someone-else' })).toThrow();
    expect(() => sanitizeSnapshot({ ...snapshot(), layout: { ...emptyLayout(), width: -1 } })).toThrow();
  });
});
