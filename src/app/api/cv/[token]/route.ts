import { route } from '@/lib/http/route';
import { cvParams, cvResponse } from '@/lib/profiles/schemas';
import { publicCv } from '@/lib/profiles/service';

export const GET = route(
  {
    summary: 'Read a public professional CV',
    description: 'Returns the public CV view without email or phone.',
    access: 'public',
    limit: { name: 'public-cv', max: 30, windowSec: 60 },
    params: cvParams,
    response: cvResponse,
  },
  async ({ params }) => publicCv(params.token),
);
