import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { createOffer, listOffers } from '@/lib/offers/service';
import { createOfferBody, offerListResponse, offerQuery, offerResponse } from '@/lib/offers/schemas';

export const POST = route(
  {
    summary: 'Create a job offer draft',
    description: 'Project Managers publish for sales promoters; HR Managers publish for project managers. targetRole is derived from the principal role.',
    access: [Role.PROJECT_MANAGER, Role.HR_MANAGER],
    body: createOfferBody,
    response: offerResponse,
    status: 201,
  },
  async ({ user, body }) => created(await createOffer(user, body)),
);

export const GET = route(
  {
    summary: 'List owned job offers',
    description: 'Project Managers and HR Managers see their own offers; Admins see all offers.',
    access: [Role.PROJECT_MANAGER, Role.HR_MANAGER, Role.ADMIN],
    query: offerQuery,
    response: offerListResponse,
  },
  async ({ user, query }) => listOffers(user, query),
);
