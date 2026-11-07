import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { photoOf, removePhoto } from '@/lib/teams/photos';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  {
    summary: 'A stand photo',
    description: 'The JPEG itself, for the promoter who took it or their project manager; 404 for anyone else. Kept privately by the browser for an hour.',
    access: [Role.PROJECT_MANAGER, Role.SALES_PROMOTER],
    params: idParams,
  },
  async ({ user, params }) => {
    const data = await photoOf(user, params.id);
    return new Response(new Uint8Array(data), { headers: { 'Content-Type': 'image/jpeg', 'Content-Length': String(data.length), 'Cache-Control': 'private, max-age=3600' } });
  },
);

export const DELETE = route(
  {
    summary: 'Remove a photo of my stand',
    description: 'The calling Sales Promoter removes a photo they took today. 404 otherwise.',
    access: [Role.SALES_PROMOTER],
    params: idParams,
    response: z.object({ id: z.string() }),
  },
  async ({ user, params }) => removePhoto(user, params.id),
);
