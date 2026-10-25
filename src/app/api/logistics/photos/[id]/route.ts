import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { photoFor } from '@/lib/logistics/reception';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  { summary: 'A reception photo (image bytes)', access: [Role.COMPANY], params: idParams },
  async ({ user, params }) => {
    const photo = await photoFor(user, params.id);
    return new Response(new Uint8Array(photo.data), {
      headers: { 'content-type': photo.contentType, 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' },
    });
  },
);
