import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { idParams, offerResponse, patchOfferBody } from '@/lib/offers/schemas';
import { getOffer, updateOffer } from '@/lib/offers/service';

export const GET = route(
  {
    summary: 'Get an owned job offer',
    description: 'Only the offer owner can read this detail endpoint.',
    access: [Role.PROJECT_MANAGER, Role.HR_MANAGER],
    params: idParams,
    response: offerResponse,
  },
  async ({ user, params }) => getOffer(user, params.id),
);

export const PATCH = route(
  {
    summary: 'Edit an owned job offer',
    description: 'Owners can edit drafts; HR Managers can also edit their open offers targeting project managers. targetRole, status and counters are server-owned.',
    access: [Role.PROJECT_MANAGER, Role.HR_MANAGER],
    params: idParams,
    body: patchOfferBody,
    response: offerResponse,
  },
  async ({ user, params, body }) => updateOffer(user, params.id, body),
);
