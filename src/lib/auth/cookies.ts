import type { NextResponse } from 'next/server';
import { env } from '../env';

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';

/** Both tokens live in httpOnly cookies, so page JavaScript never sees them (XSS can't steal them). */
export function setSessionCookies(res: NextResponse, s: { accessToken: string; refreshToken: string; refreshExpiresAt: Date }) {
  const e = env();
  res.cookies.set(ACCESS_COOKIE, s.accessToken, {
    httpOnly: true,
    secure: e.cookieSecure,
    sameSite: 'lax', // Lax so a link from another site still lands you logged in; writes are protected by the Origin check
    path: '/',
    maxAge: e.accessTtlSeconds,
  });
  res.cookies.set(REFRESH_COOKIE, s.refreshToken, {
    httpOnly: true,
    secure: e.cookieSecure,
    sameSite: 'strict',
    path: '/api/auth', // only sent to the auth endpoints
    expires: s.refreshExpiresAt,
  });
}

export function clearSessionCookies(res: NextResponse) {
  const e = env();
  res.cookies.set(ACCESS_COOKIE, '', { httpOnly: true, secure: e.cookieSecure, sameSite: 'lax', path: '/', maxAge: 0 });
  res.cookies.set(REFRESH_COOKIE, '', { httpOnly: true, secure: e.cookieSecure, sameSite: 'strict', path: '/api/auth', maxAge: 0 });
}
