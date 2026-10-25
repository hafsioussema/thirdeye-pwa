import { route } from '@/lib/http/route';
import { receptionViewResponse, tokenParams } from '@/lib/logistics/delivery-schemas';
import { receptionView } from '@/lib/logistics/reception';

export const GET = route(
  {
    summary: 'A delivery to receive (QR of the delivery note, no account)',
    description: 'What should arrive, and the reception once done. The link opens this delivery only.',
    access: 'public',
    limit: { name: 'logistics-reception', max: 120, windowSec: 60 },
    params: tokenParams,
    response: receptionViewResponse,
  },
  async ({ params }) => receptionView(params.token),
);
