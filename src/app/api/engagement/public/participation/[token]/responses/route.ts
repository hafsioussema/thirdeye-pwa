import { rateLimit } from '@/lib/http/rate-limit';
import { submitResponse } from '@/lib/engagement/participation';
import { submitBody, tokenParams } from '@/lib/engagement/schemas';
import { sessionIdOf } from '@/lib/engagement/tokens';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Public: submit a survey and receive a coupon if one is available',
    description:
      'No account, no personal data. `submissionKey` (a UUID per page load) makes a retry return the original result instead of a second response or coupon; it is retry protection, not proof that one person answered once. ' +
      'When the offer has run out the answers are still kept and `outcome` is `none_exhausted`.',
    access: 'public',
    params: tokenParams,
    body: submitBody,
    limit: { name: 'engagement-submit', max: 20, windowSec: 60 },
  },
  async ({ params, body }) => {
    // A second, per-session ceiling: many phones behind one Wi-Fi are fine, a flood against one QR is not.
    await rateLimit(`engagement-session:${sessionIdOf(params.token)}`, 300, 600);
    return submitResponse(params.token, body);
  },
);
