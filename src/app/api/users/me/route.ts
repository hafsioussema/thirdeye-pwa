import { route } from '@/lib/http/route';
import { userResponse } from '@/lib/users/schemas';
import { me } from '@/lib/users/service';

export const GET = route(
  {
    summary: 'Own profile',
    description: 'Allowed while restricted, so the app can see why (`hiredAt`, `mustChangePassword`).',
    access: 'any',
    allowRestricted: true,
    response: userResponse,
  },
  async ({ user }) => me(user),
);
