import { NextResponse } from 'next/server';
import { clearSessionCookies, setSessionCookies } from './cookies';
import type { Issued } from './service';

/** JSON body for the app + the two httpOnly cookies. The tokens themselves are never in the body. */
export function withSession(issued: Issued, status = 200) {
  const { accessToken, refreshToken, refreshExpiresAt, ...body } = issued;
  const res = NextResponse.json(body, { status });
  setSessionCookies(res, { accessToken, refreshToken, refreshExpiresAt });
  return res;
}

export function loggedOut() {
  const res = new NextResponse(null, { status: 204 });
  clearSessionCookies(res);
  return res;
}
