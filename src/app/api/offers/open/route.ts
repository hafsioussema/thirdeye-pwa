import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { listOpenOffers } from '@/lib/offers/service';
import { offerListResponse, openOfferQuery } from '@/lib/offers/schemas';

export const GET = route(
  {
    summary: 'List open job offers',
    description: 'Sales promoters see open offers targeting sales promoters; project managers see those targeting project managers.',
    access: [Role.SALES_PROMOTER, Role.PROJECT_MANAGER],
    allowRestricted: true,
    query: openOfferQuery,
    response: offerListResponse,
  },
  async ({ user, query }) => {
    const near = query.near?.split(',').map(Number) as [number, number] | undefined;
    return listOpenOffers(user, { ...query, near });
  },
);
