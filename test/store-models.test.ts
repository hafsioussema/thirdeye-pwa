import { describe, expect, it } from 'vitest';
import { Store } from '@/models/Store';
import { Store as CatalogStore } from '@/models/CatalogStore';

describe('marketplace and map catalog storage', () => {
  it('keeps incompatible store records in separate collections', () => {
    expect(Store.collection.name).toBe('stores');
    expect(CatalogStore.collection.name).toBe('catalogstores');
    expect(Store.schema.path('location.coordinates')).toBeDefined();
    expect(CatalogStore.schema.path('location.lat')).toBeDefined();
    expect(Store.schema.path('ownerId').isRequired).toBe(true);
    expect(CatalogStore.schema.path('createdBy').isRequired).toBe(true);
  });
});
