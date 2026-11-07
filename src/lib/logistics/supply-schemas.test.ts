import { describe, expect, it } from 'vitest';
import { orderPreset } from './supply-schemas';

describe('orderPreset', () => {
  const site = 'a'.repeat(24);
  const p1 = 'b'.repeat(24);
  it('reads a site and products with quantities from the URL, and ignores anything else', () => {
    expect(orderPreset(site, `${p1}:300`)).toEqual({ siteId: site, supplies: [{ supplyId: p1, quantity: 300 }] });
    expect(orderPreset(site, [`${p1}:2`, 'x:5', `${p1}:0`, `${p1}:abc`])).toEqual({ siteId: site, supplies: [{ supplyId: p1, quantity: 2 }] });
    expect(orderPreset(site, undefined)).toBeUndefined();
    expect(orderPreset('nope', `${p1}:3`)).toBeUndefined();
  });

  it('reads the campaign the order serves, alone or with a site', () => {
    expect(orderPreset(undefined, undefined, site)).toEqual({ supplies: [], campaignId: site });
    expect(orderPreset(site, `${p1}:4`, p1)).toEqual({ siteId: site, supplies: [{ supplyId: p1, quantity: 4 }], campaignId: p1 });
    expect(orderPreset(undefined, undefined, 'nope')).toBeUndefined();
  });
});
