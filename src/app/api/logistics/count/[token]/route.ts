import { route } from '@/lib/http/route';
import { tokenParams } from '@/lib/logistics/delivery-schemas';
import { countView, submitCount } from '@/lib/logistics/supplies';
import { countBody, countViewResponse } from '@/lib/logistics/supply-schemas';

export const GET = route(
  {
    summary: 'A site to count (QR of the stand, no account)',
    description: "The brand's products, to count by scanning their barcode. The link opens this site only; a new one stops it.",
    access: 'public',
    limit: { name: 'logistics-count', max: 120, windowSec: 60 },
    params: tokenParams,
    response: countViewResponse,
  },
  async ({ params }) => countView(params.token),
);

export const POST = route(
  {
    summary: 'Send a count of a site',
    description: 'Each product as seen; products not listed are not counted. Sent again with the same batchId, nothing changes.',
    access: 'public',
    limit: { name: 'logistics-count', max: 30, windowSec: 60 },
    params: tokenParams,
    body: countBody,
    response: countViewResponse,
  },
  async ({ params, body }) => submitCount(params.token, body),
);
