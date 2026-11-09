import { describe, expect, it } from 'vitest';
import { codeLookup, couponCode, formatCode, looksLikeParticipationToken, normalizeCode, participationToken, verifyParticipationToken } from './tokens';

const id = 'a'.repeat(24);

describe('participation links', () => {
  it('verify for their session and version only', () => {
    const t = participationToken(id, 0);
    expect(looksLikeParticipationToken(t)).toBe(true);
    expect(verifyParticipationToken(t, 0)).toBe(true);
    expect(verifyParticipationToken(t, 1)).toBe(false); // rotated: the old QR is dead
    expect(verifyParticipationToken(`${'b'.repeat(24)}.${t.split('.')[1]}`, 0)).toBe(false);
    expect(verifyParticipationToken(`${id}.${'x'.repeat(32)}`, 0)).toBe(false);
    expect(verifyParticipationToken('garbage', 0)).toBe(false);
  });
  it('a new version gives a different token', () => expect(participationToken(id, 1)).not.toBe(participationToken(id, 0)));
});

describe('coupon codes', () => {
  it('are 12 unambiguous characters, stable per coupon, different across coupons', () => {
    const c = couponCode(id);
    expect(c).toMatch(/^[0-9A-HJKMNP-TV-Z]{12}$/);
    expect(couponCode(id)).toBe(c);
    const many = new Set(Array.from({ length: 2000 }, (_, i) => couponCode(`${i}`.padStart(24, '0'))));
    expect(many.size).toBe(2000);
  });
  it('are read back from a grouped code, lowercase, with look-alikes, or a coupon URL', () => {
    const c = couponCode(id);
    expect(normalizeCode(formatCode(c))).toBe(c);
    expect(normalizeCode(formatCode(c).toLowerCase())).toBe(c);
    expect(normalizeCode(`https://x.tn/coupon/${formatCode(c)}?a=1`)).toBe(c);
    expect(normalizeCode('0O1I-0000-0000')).toBe('001100000000');
    expect(normalizeCode('short')).toBeNull();
    expect(normalizeCode('UUUU-UUUU-UUUU')).toBeNull();
  });
  it('are indexed by a keyed lookup, not by the code itself', () => {
    const c = couponCode(id);
    expect(codeLookup(c)).not.toContain(c);
    expect(codeLookup(c)).toBe(codeLookup(c));
    expect(codeLookup(c)).not.toBe(codeLookup(couponCode('b'.repeat(24))));
  });
});
