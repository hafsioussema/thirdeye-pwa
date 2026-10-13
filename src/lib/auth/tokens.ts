import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { env } from '../env';

const key = () => new TextEncoder().encode(env().jwtSecret);

/** Claims are only identity pointers (sub = user id, sid = session id). Role/status are re-read from the DB on every request. */
export function signAccessToken(userId: string, sessionId: string) {
  const e = env();
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer(e.jwtIssuer)
    .setAudience(e.jwtAudience)
    .setIssuedAt()
    .setExpirationTime(`${e.accessTtlSeconds}s`)
    .sign(key());
}

/** Algorithm pinned to HS256; issuer, audience and expiry are checked. Returns null for anything invalid. */
export async function verifyAccessToken(token: string): Promise<{ sub: string; sid: string } | null> {
  try {
    const e = env();
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'], issuer: e.jwtIssuer, audience: e.jwtAudience });
    return typeof payload.sub === 'string' && typeof payload.sid === 'string' ? { sub: payload.sub, sid: payload.sid } : null;
  } catch {
    return null;
  }
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const newRefreshToken = () => randomBytes(32).toString('base64url');
