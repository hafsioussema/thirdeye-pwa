import { NextResponse } from 'next/server';
import { clearSessionCookies, REFRESH_COOKIE } from '@/lib/auth/cookies';
import { withSession } from '@/lib/auth/respond';
import { sessionResponse } from '@/lib/auth/schemas';
import { refresh } from '@/lib/auth/service';
import { HttpError } from '@/lib/http/errors';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Get a new access token',
    description:
      'Reads the `refresh_token` cookie and rotates it: each token works once, replaying an old one ends the session. ' +
      'Call it when the access cookie has expired (any 401), one request at a time. 10/min/IP.',
    access: 'public',
    limit: { name: 'refresh', max: 10, windowSec: 60 },
    usesRefreshCookie: true,
    response: sessionResponse,
  },
  async ({ req, ip }) => {
    try {
      return withSession(await refresh(req.cookies.get(REFRESH_COOKIE)?.value, { ip, userAgent: req.headers.get('user-agent') ?? undefined }));
    } catch (e) {
      if (!(e instanceof HttpError) || e.status !== 401) throw e;
      const res = NextResponse.json({ message: e.message }, { status: 401 });
      clearSessionCookies(res); // dead token: stop the browser resending it
      return res;
    }
  },
);
