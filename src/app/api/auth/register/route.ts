import { withSession } from '@/lib/auth/respond';
import { registerBody, sessionResponse } from '@/lib/auth/schemas';
import { register } from '@/lib/auth/service';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Sign up (COMPANY, PROJECT_MANAGER or SALES_PROMOTER)',
    description:
      'Any other role is rejected with 400. Logs the user in: same response as login, sets the session cookies. ' +
      'Project managers start as applicants (`hiredAt: null`) until an HR_MANAGER hires them; sales promoters are hired at once. 409 if the email exists. 5/min/IP.',
    access: 'public',
    limit: { name: 'register', max: 5, windowSec: 60 },
    body: registerBody,
    response: sessionResponse,
    status: 201,
  },
  async ({ body, req, ip }) => withSession(await register(body, { ip, userAgent: req.headers.get('user-agent') ?? undefined }), 201),
);
