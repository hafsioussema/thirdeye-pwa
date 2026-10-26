import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../env';

/**
 * Credentials of the engagement module. Nothing secret is stored: they are HMACs of ids with a server secret, like the
 * logistics links (lib/logistics/tokens.ts), so a database copy gives nobody a working link or coupon code.
 *
 * - Participation link: `<sessionId>.<signature>`; the signature covers the session's `linkVersion`, so rotating the
 *   version revokes every printed QR of the session.
 * - Coupon code: 12 characters (60 bits) derived from the coupon id, shown as XXXX-XXXX-XXXX. The database indexes only
 *   a keyed lookup of it. Guessing one is impractical, and the routes that accept a code are rate limited.
 */
const mac = (label: string, data: string) => createHmac('sha256', env().engagementSecret).update(`thirdeye:engagement:${label}:${data}`).digest();

const signLink = (sessionId: string, version: number) => mac('link', `${sessionId}:${version}`).toString('base64url').slice(0, 32);

export const participationToken = (sessionId: string, version: number) => `${sessionId}.${signLink(sessionId, version)}`;

/** The session id a link points to (to be checked with `verifyParticipationToken` once the session is loaded). */
export const sessionIdOf = (token: string) => token.split('.')[0];

export function verifyParticipationToken(token: string, version: number): boolean {
  const [id, sig] = token.split('.');
  if (!id || !sig) return false;
  const want = Buffer.from(signLink(id, version));
  const got = Buffer.from(sig);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Link tokens look like `<24 hex>.<32 base64url>`: anything else is rejected before touching the database. */
export const looksLikeParticipationToken = (t: string) => /^[a-f\d]{24}\.[\w-]{32}$/i.test(t);

// Crockford base32: no I, L, O, U, so a code read aloud or typed from a printout is hard to get wrong.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 12;

export function couponCode(couponId: string): string {
  const bytes = mac('coupon', couponId);
  let out = '';
  // 5 bits per character, read straight from the HMAC bytes (12 characters = the first 60 bits).
  for (let i = 0; i < CODE_LENGTH; i++) {
    const bit = i * 5;
    const pair = (bytes[bit >> 3] << 8) | bytes[(bit >> 3) + 1];
    out += ALPHABET[(pair >> (11 - (bit & 7))) & 31];
  }
  return out;
}

export const formatCode = (code: string) => code.match(/.{1,4}/g)!.join('-');

/** What a person typed or a scanner read (a bare code, a grouped code or a coupon URL) -> the 12 canonical characters, or null. */
export function normalizeCode(input: string): string | null {
  const last = input.trim().split(/[?#]/)[0].split('/').filter(Boolean).pop() ?? '';
  const cleaned = last.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  return cleaned.length === CODE_LENGTH && [...cleaned].every((c) => ALPHABET.includes(c)) ? cleaned : null;
}

/** The value stored and indexed for a code. */
export const codeLookup = (code: string) => mac('lookup', code).toString('base64url').slice(0, 43);
