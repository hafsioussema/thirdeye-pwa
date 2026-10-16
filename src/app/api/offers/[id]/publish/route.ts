import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { idParams, offerResponse } from '@/lib/offers/schemas';
import { publishOffer } from '@/lib/offers/service';

export const POST = route(
  {
    summary: 'Publish a job offer',
    description: 'Atomically changes a draft offer to OPEN and emits job.published.',
    access: [Role.PROJECT_MANAGER, Role.HR_MANAGER],
    params: idParams,
    response: offerResponse,
  },
  async ({ user, params }) => publishOffer(user, params.id),
);
