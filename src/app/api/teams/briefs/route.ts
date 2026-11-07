import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { listBriefs, sendBrief } from '@/lib/teams/briefs';
import { briefBody, briefResponse } from '@/lib/teams/schemas';

export const POST = route(
  {
    summary: 'Send a brief',
    description:
      "The calling Project Manager sends a brief to their whole team, the promoters of one of their stores, or one promoter of their team. The recipients come from the caller's current assignments (today or later), never from the request; 404 when nobody matches. Each recipient is notified.",
    access: [Role.PROJECT_MANAGER],
    body: briefBody,
    response: briefResponse,
    status: 201,
  },
  async ({ user, body }) => Response.json(await sendBrief(user, body), { status: 201 }),
);

export const GET = route(
  {
    summary: 'My briefs',
    description: "The caller's briefs of the last 30 days, latest first, with each recipient's reading time and reply.",
    access: [Role.PROJECT_MANAGER],
    response: z.array(briefResponse),
  },
  async ({ user }) => listBriefs(user),
);
