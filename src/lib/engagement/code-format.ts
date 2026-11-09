// Pure helpers for coupon codes, shared with client components (no node:crypto here).

// Crockford base32: no I, L, O, U, so a code read aloud or typed from a printout is hard to get wrong.
export const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const CODE_LENGTH = 12;

export const formatCode = (code: string) => code.match(/.{1,4}/g)!.join('-');

/** What a person typed or a scanner read (a bare code, a grouped code or a coupon URL) -> the 12 canonical characters, or null. */
export function normalizeCode(input: string): string | null {
  const last = input.trim().split(/[?#]/)[0].split('/').filter(Boolean).pop() ?? '';
  const cleaned = last.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  return cleaned.length === CODE_LENGTH && [...cleaned].every((c) => ALPHABET.includes(c)) ? cleaned : null;
}
