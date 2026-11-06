import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { addPhoto } from '@/lib/teams/photos';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'must be a 24-character hex id');

export const POST = route(
  {
    summary: 'Add a photo of my stand',
    description:
      "The calling Sales Promoter adds a photo of their stand today (their own assignment, a day they checked in, 409 `NOT_CHECKED_IN` / `NOT_TODAY`): a JPEG resized on the phone, sent as a data URL, 800 KB at most (413), checked from its bytes; 3 a day (409 `TOO_MANY_PHOTOS`). 404 for anyone else's assignment.",
    access: [Role.SALES_PROMOTER],
    body: z.strictObject({ assignmentId: objectId, image: z.string().min(16).max(1_100_000).describe('data:image/jpeg;base64,...') }),
    response: z.object({ id: z.string(), at: z.string() }),
    status: 201,
  },
  async ({ user, body }) => Response.json(await addPhoto(user, body), { status: 201 }),
);
