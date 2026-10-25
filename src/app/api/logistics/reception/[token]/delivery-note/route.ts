import { route } from '@/lib/http/route';
import { deliveryNoteBody, deliveryNoteResponse, tokenParams } from '@/lib/logistics/delivery-schemas';
import { readNote } from '@/lib/logistics/reception';

export const POST = route(
  {
    summary: 'Read the paper delivery note with AI',
    description: 'The lines of a delivery_note photo, each with our category and what the order expects. A proposal: the person confirms. 503 AI_UNAVAILABLE without a key or when no model answers.',
    access: 'public',
    limit: { name: 'logistics-ai', max: 10, windowSec: 60 },
    params: tokenParams,
    body: deliveryNoteBody,
    response: deliveryNoteResponse,
  },
  async ({ params, body }) => readNote(params.token, body.photoId),
);
