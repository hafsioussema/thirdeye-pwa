import { noContent, route } from '@/lib/http/route';
import { Role } from '@/lib/auth/roles';
import { shareResponse } from '@/lib/profiles/schemas';
import { disableShare, enableShare } from '@/lib/profiles/service';

export const POST = route(
  {
    summary: 'Enable professional CV sharing',
    description: 'Regenerates the public CV link for the caller. The bearer value is stored only as a hash.',
    access: [Role.PROJECT_MANAGER, Role.SALES_PROMOTER],
    response: shareResponse,
  },
  async ({ user }) => enableShare(user),
);

export const DELETE = route(
  {
    summary: 'Disable professional CV sharing',
    access: [Role.PROJECT_MANAGER, Role.SALES_PROMOTER],
    status: 204,
  },
  async ({ user }) => {
    await disableShare(user);
    return noContent();
  },
);
