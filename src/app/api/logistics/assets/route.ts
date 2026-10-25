import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { createAssets, listAssets } from '@/lib/logistics/assets';
import { assetResponse, createAssetsBody, listAssetsQuery } from '@/lib/logistics/schemas';

export const GET = route(
  { summary: "The caller's equipment", description: 'Latest change first, at most 200.', access: [Role.COMPANY], query: listAssetsQuery, response: z.array(assetResponse) },
  async ({ user, query }) => listAssets(user, query),
);

export const POST = route(
  {
    summary: 'Add equipment to a depot',
    description: '1 to 50 identical pieces at once; each gets its own code for its QR label and a "created" line in its passport.',
    access: [Role.COMPANY],
    body: createAssetsBody,
    response: z.array(assetResponse),
    status: 201,
  },
  async ({ user, body }) => created(await createAssets(user, body)),
);
