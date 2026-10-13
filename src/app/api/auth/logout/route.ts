import { REFRESH_COOKIE } from '@/lib/auth/cookies';
import { loggedOut } from '@/lib/auth/respond';
import { logout } from '@/lib/auth/service';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Log out this device',
    description: 'Deletes the session of the refresh cookie and clears both cookies. Idempotent.',
    access: 'public',
    usesRefreshCookie: true,
    status: 204,
  },
  async ({ req }) => {
    await logout(req.cookies.get(REFRESH_COOKIE)?.value);
    return loggedOut();
  },
);
