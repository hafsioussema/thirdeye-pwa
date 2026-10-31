import { route } from '@/lib/http/route';
import { damageBody, damageResponse, tokenParams } from '@/lib/logistics/delivery-schemas';
import { assessPhoto } from '@/lib/logistics/reception';

export const POST = route(
  {
    summary: 'Assess a photo of a damaged piece with AI',
    description: 'The condition it proposes and what it sees, from a `damage` photo already sent. A proposal: the person decides. 503 AI_UNAVAILABLE without a key or when no model answers.',
    access: 'public',
    limit: { name: 'logistics-ai', max: 10, windowSec: 60 },
    params: tokenParams,
    body: damageBody,
    response: damageResponse,
  },
  async ({ params, body }) => assessPhoto(params.token, body.photoId),
);
