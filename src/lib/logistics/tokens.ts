import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../env';

/**
 * Links without an account (lot 2/4, lot 5 for counting on a site): `<id>.<signature>`. The signature is an HMAC of the kind, the id and a version
 * with the server secret, so nothing secret is stored, a delivery note's QR can be printed again, and a new driver link
 * (version + 1) stops the previous one. A link only ever opens its own tour or delivery.
 */
export type LinkKind = 'driver' | 'reception' | 'count';

const sign = (kind: LinkKind, id: string, version: number) =>
  createHmac('sha256', env().jwtSecret).update(`thirdeye:logistics:${kind}:${id}:${version}`).digest('base64url').slice(0, 32);

export const linkToken = (kind: LinkKind, id: string, version = 0) => `${id}.${sign(kind, id, version)}`;

/** The id a link points to (checked with `verifyLink` once its document, and so its version, is loaded). */
export const linkId = (token: string) => token.split('.')[0];

export function verifyLink(kind: LinkKind, token: string, version = 0) {
  const [id, sig] = token.split('.');
  const want = Buffer.from(sign(kind, id, version));
  const got = Buffer.from(sig ?? '');
  return got.length === want.length && timingSafeEqual(got, want);
}
