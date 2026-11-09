import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { IMAGE_MAX_BYTES, uploadImage } from '@/lib/engagement/images';
import { created, route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Upload a picture for a survey question',
    description:
      `JPEG, PNG or WebP, at most ${IMAGE_MAX_BYTES / 1024} KB (the builder shrinks it first), sent and stored as base64. The type is read from the bytes, never from a name or declared type. ` +
      'Returns the `key` a question references (and its public `url`). Pictures are immutable and belong to the brand that uploaded them; a question can only use its own brand\'s pictures.',
    access: [Role.COMPANY],
    body: z.strictObject({ data: z.string().min(1).max(Math.ceil((IMAGE_MAX_BYTES * 4) / 3) + 8) }),
    status: 201,
    limit: { name: 'engagement-image-upload', max: 30, windowSec: 60 },
  },
  async ({ user, body }) => created(await uploadImage(user, body.data)),
);
