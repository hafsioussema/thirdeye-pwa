import { route } from '@/lib/http/route';
import { positionBody, tokenParams } from '@/lib/logistics/delivery-schemas';
import { driverPosition } from '@/lib/logistics/tours';
import { z } from 'zod';

export const POST = route(
  { summary: "The driver's phone position, while the run is on", access: 'public', limit: { name: 'logistics-position', max: 60, windowSec: 60 }, params: tokenParams, body: positionBody, response: z.object({ ok: z.boolean() }) },
  async ({ params, body }) => driverPosition(params.token, body),
);
