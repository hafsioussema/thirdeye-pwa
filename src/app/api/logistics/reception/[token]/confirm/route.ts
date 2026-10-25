import { route } from '@/lib/http/route';
import { confirmReceptionBody, receptionViewResponse, tokenParams } from '@/lib/logistics/delivery-schemas';
import { confirmReception } from '@/lib/logistics/reception';

export const POST = route(
  {
    summary: 'Confirm a reception',
    description: 'Checked pieces go on site, damaged ones get their condition; missing, extra and damaged pieces become incidents. Sent again with the same batchId, nothing changes.',
    access: 'public',
    limit: { name: 'logistics-reception', max: 30, windowSec: 60 },
    params: tokenParams,
    body: confirmReceptionBody,
    response: receptionViewResponse,
  },
  async ({ params, body }) => confirmReception(params.token, body),
);
