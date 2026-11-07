import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { swapAnswerBody, swapResponse } from '@/lib/teams/schemas';
import { answerSwap } from '@/lib/teams/swaps';
import { idParams } from '@/lib/users/schemas';

export const PATCH = route(
  {
    summary: 'Answer a day swap request',
    description:
      'The colleague asked accepts (their project manager is asked to approve) or declines (the asker is told). Accepting only while free that day: no mission, no day they cannot work, no other day swap taken then (409 `BUSY`). Once accepted, `accept: false` withdraws until the manager decides; otherwise once (409 `ALREADY_ANSWERED`). A request whose day is over or no longer in the mission is expired (409 `EXPIRED`). 404 for a request not asked to the caller.',
    access: [Role.SALES_PROMOTER],
    params: idParams,
    body: swapAnswerBody,
    response: swapResponse,
  },
  async ({ user, params, body }) => answerSwap(user, params.id, body.accept),
);
