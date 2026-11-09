import { z } from 'zod';
import { publicImage } from '@/lib/engagement/images';
import { HttpError } from '@/lib/http/errors';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: 'Public: a survey question picture',
    description: 'No login: customers load it from the survey page. The 128-bit key is the capability; the bytes never change for a key, so they are cached for a year. Served as an inert image (nosniff, no scripts).',
    access: 'public',
    params: z.strictObject({ key: z.string().max(64) }),
    limit: { name: 'engagement-image-read', max: 600, windowSec: 60 },
  },
  async ({ params }) => {
    const image = await publicImage(params.key);
    if (!image) throw new HttpError(404, 'Not Found');
    return new Response(new Uint8Array(image.bytes), {
      headers: {
        'content-type': image.contentType,
        'content-length': String(image.bytes.length),
        'cache-control': 'public, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; sandbox",
        'cross-origin-resource-policy': 'same-origin',
      },
    });
  },
);
