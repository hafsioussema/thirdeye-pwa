import { publicView } from '@/lib/engagement/participation';
import { tokenParams } from '@/lib/engagement/schemas';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: 'Public: what a customer sees when scanning a session QR',
    description: 'No account. Only published participation content: survey questions and the offer teaser. 404 for a forged or rotated (revoked) link. `state` says whether answers are accepted now.',
    access: 'public',
    params: tokenParams,
    limit: { name: 'engagement-public-read', max: 120, windowSec: 60 },
  },
  async ({ params }) => publicView(params.token),
);
