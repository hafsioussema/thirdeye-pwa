import { describe, expect, it } from 'vitest';
import { eanFrom } from './ean';

describe('eanFrom', () => {
  it('reads EAN-13 and EAN-8 with a right check digit', () => {
    expect(eanFrom('6191234567897')).toBe('6191234567897');
    expect(eanFrom('619 1234 56789 7')).toBe('6191234567897');
    expect(eanFrom('96385074')).toBe('96385074');
    expect(eanFrom('036000291452')).toBe('0036000291452'); // UPC-A
  });

  it('refuses a wrong check digit, a wrong length or letters', () => {
    expect(eanFrom('6191234567890')).toBeNull();
    expect(eanFrom('96385075')).toBeNull();
    expect(eanFrom('12345')).toBeNull();
    expect(eanFrom('ABCDEF')).toBeNull();
  });
});
