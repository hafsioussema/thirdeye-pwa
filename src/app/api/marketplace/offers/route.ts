import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { createOfferBody, offerResponse } from '@/lib/spaces/schemas';
import { createOffer, listMarketplaceOffers } from '@/lib/spaces/service';

const listOffersQuery = z.strictObject({
  city: z.string().max(100).optional(),
  minSurface: z.coerce.number().min(0).optional(),
  maxPricePerDay: z.coerce.number().min(0).optional(),
});

export const GET = route(
  {
    summary: 'List published marketplace offers',
    description: 'Returns available space offers with filters for city, min surface area, and max price.',
    access: 'any',
    query: listOffersQuery,
    response: z.array(z.any()),
  },
  async ({ query }) => listMarketplaceOffers(query),
);

export const POST = route(
  {
    summary: 'Publish a space offer',
    description: 'Publishes a promotional space with its daily/weekly pricing onto the marketplace.',
    access: [Role.HYPERMARKET, Role.COMPANY, Role.ADMIN],
    body: createOfferBody,
    response: offerResponse,
    status: 201,
  },
  async ({ user, body }) => created(await createOffer(user, body)),
);
