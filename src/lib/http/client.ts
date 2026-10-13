import type { NextRequest } from 'next/server';
import { env } from '../env';

/**
 * Client IP, for rate limiting and audit logs. Next gives route handlers no socket address, so we read
 * X-Forwarded-For, trusting only the last TRUST_PROXY entries (the ones our own proxies appended).
 * With TRUST_PROXY=0 (no proxy) the header is attacker-controlled, so it is ignored.
 */
export function clientIp(req: NextRequest): string {
  const hops = env().trustProxy;
  if (!hops) return 'unknown';
  const parts = (req.headers.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return parts[parts.length - hops] ?? 'unknown';
}

/**
 * CSRF defence for cookie-authenticated writes: a browser always sends Origin / Sec-Fetch-Site on cross-site
 * requests, so a mismatch means another site is driving the user's browser. Non-browser clients send neither.
 */
export function isSameOrigin(req: NextRequest): boolean {
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.headers.get('origin');
  if (!origin) return true;
  if (origin === env().appOrigin) return true;
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
