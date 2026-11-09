import { Role } from '@/lib/auth/roles';
import { deletePreset } from '@/lib/campaigns/presets';
import { noContent, route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

export const DELETE = route(
  {
    summary: 'Remove an objective or a mission from the brand\'s list',
    description: 'Campaigns that used it keep their copy of the label. 404 for anything that is not the caller\'s.',
    access: [Role.COMPANY],
    params: idParams,
    status: 204,
  },
  async ({ user, params }) => {
    await deletePreset(user, params.id);
    return noContent();
  },
);
