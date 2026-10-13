import { withSession } from '@/lib/auth/respond';
import { loginBody, sessionResponse } from '@/lib/auth/schemas';
import { login } from '@/lib/auth/service';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Log in',
    description:
      'Sets the `access_token` and `refresh_token` httpOnly cookies. Wrong email, wrong password, locked and deactivated accounts all return the same 401. ' +
      '5 failures lock the account for 15 minutes. 10/min/IP.',
    access: 'public',
    limit: { name: 'login', max: 10, windowSec: 60 },
    body: loginBody,
    response: sessionResponse,
  },
  async ({ body, req, ip }) => withSession(await login(body.email, body.password, { ip, userAgent: req.headers.get('user-agent') ?? undefined })),
);
