import { describe, expect, it } from 'vitest';
import { eanBars, eanFrom, newEan } from './ean';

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

describe('newEan and eanBars', () => {
  it('makes valid in-house codes (starting with 2)', () => {
    for (let i = 0; i < 50; i++) {
      const ean = newEan();
      expect(ean).toMatch(/^2\d{12}$/);
      expect(eanFrom(ean)).toBe(ean);
    }
  });

  it('draws the 95 modules: guards, the left digits in the parity of the first, the right ones', () => {
    // Read back by zxing when the code was written (32 codes); this pins one of them.
    const bars = eanBars('4006381333931')!;
    expect(bars).toHaveLength(95);
    expect([bars.slice(0, 3), bars.slice(45, 50), bars.slice(92)]).toEqual(['101', '01010', '101']);
    expect(bars.slice(3, 10)).toBe('0001101'); // 0 in L (4 = LGLLGG)
    expect(bars.slice(10, 17)).toBe('0100111'); // 0 in G
    expect(bars.slice(85, 92)).toBe('1100110'); // 1 in R
    expect(eanBars('96385074')).toBeNull();
    expect(eanBars('4006381333930')).toBeNull();
  });
});
