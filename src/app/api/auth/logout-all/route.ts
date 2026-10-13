import { loggedOut } from '@/lib/auth/respond';
import { logoutAll } from '@/lib/auth/service';
import { route } from '@/lib/http/route';

export const POST = route(
  { summary: 'Log out every device', description: 'Allowed while the account is restricted.', access: 'any', allowRestricted: true, status: 204 },
  async ({ user }) => {
    await logoutAll(user);
    return loggedOut();
  },
);
