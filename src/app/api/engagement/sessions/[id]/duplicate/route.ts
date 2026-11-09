import { Role } from '@/lib/auth/roles';
import { duplicateSessionBody, idParams } from '@/lib/engagement/schemas';
import { duplicateSession } from '@/lib/engagement/sessions';
import { created, route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Duplicate a session as a new draft',
    description: 'Same stand, pinned survey version, offer and promoter; new dates (default one week later, which must still fit the booked stand period) and a new participation link.',
    access: [Role.COMPANY],
    params: idParams,
    body: duplicateSessionBody,
    status: 201,
  },
  async ({ user, params, body }) => created(await duplicateSession(user, params.id, body)),
);
