import { changePasswordBody } from '@/lib/auth/schemas';
import { changePassword } from '@/lib/auth/service';
import { noContent, route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Change own password',
    description:
      'Allowed while restricted; the only way out of `mustChangePassword`. Signs out all other devices. ' +
      '400 if the current password is wrong (not 401, so clients do not treat it as an expired session). 10/min/IP.',
    access: 'any',
    allowRestricted: true,
    limit: { name: 'change-password', max: 10, windowSec: 60 },
    body: changePasswordBody,
    status: 204,
  },
  async ({ user, body }) => {
    await changePassword(user, body.currentPassword, body.newPassword);
    return noContent();
  },
);
