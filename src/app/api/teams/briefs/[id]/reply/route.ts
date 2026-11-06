import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { replyBrief } from '@/lib/teams/briefs';
import { briefReplyBody, myBriefResponse } from '@/lib/teams/schemas';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Answer a brief',
    description: 'The calling Sales Promoter answers a brief they received (it also marks it read); answering again replaces the answer. The project manager is notified. 404 for a brief not sent to them.',
    access: [Role.SALES_PROMOTER],
    params: idParams,
    body: briefReplyBody,
    response: myBriefResponse,
  },
  async ({ user, params, body }) => replyBrief(user, params.id, body.text),
);
