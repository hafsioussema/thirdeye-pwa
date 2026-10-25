import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { listContracts } from '@/lib/campaigns/contracts';
import { contractResponse } from '@/lib/campaigns/schemas';
import { findOwn } from '@/lib/campaigns/service';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  {
    summary: "A campaign's stand contracts",
    description: 'One per requested stand, newest first: pending until the hypermarket accepts, then to sign, then signed (or cancelled).',
    access: [Role.COMPANY],
    params: idParams,
    response: z.array(contractResponse),
  },
  async ({ user, params }) => {
    await findOwn(user, params.id); // 404 for anything that isn't the caller's
    return listContracts(user, 'all', params.id);
  },
);
