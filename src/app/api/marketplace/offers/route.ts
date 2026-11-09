import { offerListQuery } from '@/lib/spaces/list-query';
import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { createOfferBody, offerResponse } from '@/lib/spaces/schemas';
import { createOffer, listMarketplaceOffers, listOwnedOffers } from '@/lib/spaces/service';


export const GET = route(
  {
    summary: 'List published marketplace offers',
    description: 'Returns available space offers with filters for city, min surface area, and max price.',
    access: 'any',
    query: offerListQuery,
    response: z.union([z.array(z.any()),z.object({items:z.array(z.any()),total:z.number(),page:z.number(),pageSize:z.number()})]),
  },
  async ({ user, query }) => query?.owned === 'true' ? listOwnedOffers(user) : listMarketplaceOffers(query),
);

export const POST = route(
  {
    summary: 'Publish a space offer',
    description: 'Publishes a promotional space with its daily/weekly pricing onto the marketplace.',
    access: [Role.HYPERMARKET],
    body: createOfferBody,
    response: offerResponse,
    status: 201,
  },
  async ({ user, body }) => created(await createOffer(user, body)),
);
