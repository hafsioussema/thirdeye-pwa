import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { vehicleCargo } from '@/lib/ai/gemini';
import { vehicleLookupBody, vehicleLookupResponse } from '@/lib/logistics/delivery-schemas';

export const POST = route(
  {
    summary: 'Propose the load space of a van model with AI',
    description: 'For a model missing from the catalogue. A proposal to check, never saved as is. 503 AI_UNAVAILABLE when AI is not set up.',
    access: [Role.COMPANY],
    limit: { name: 'logistics-vehicle-ai', max: 10, windowSec: 60 },
    body: vehicleLookupBody,
    response: vehicleLookupResponse,
  },
  async ({ body }) => vehicleCargo(body.model),
);
