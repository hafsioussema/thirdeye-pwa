import { route } from '@/lib/http/route';
import { photoBody, photoResponse, tokenParams } from '@/lib/logistics/delivery-schemas';
import { addPhoto } from '@/lib/logistics/reception';

export const POST = route(
  {
    summary: 'A reception photo (stand, delivery note, damaged piece)',
    description: 'JPEG, PNG or WebP, at most 600 KB (shrunk on the phone). Seen only by the brand.',
    access: 'public',
    limit: { name: 'logistics-photo', max: 30, windowSec: 60 },
    params: tokenParams,
    body: photoBody,
    response: photoResponse,
    status: 201,
  },
  async ({ params, body }) => Response.json(await addPhoto(params.token, body), { status: 201 }),
);
