import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { swapDecisionBody, swapResponse } from '@/lib/teams/schemas';
import { decideSwap } from '@/lib/teams/swaps';
import { idParams } from '@/lib/users/schemas';

export const PATCH = route(
  {
    summary: 'Approve or refuse a day swap',
    description:
      "The calling Project Manager decides an accepted swap of their team. Approved: the colleague gets a one-day mission on the same stand, hours and goals, and the day leaves the asker's mission (shortened, split or cancelled). Checked again then: the day is not over (409 `DAY_OVER`), the asker did not check in (409 `ALREADY_CHECKED_IN`), the colleague is free (409 `ASSIGNMENT_CONFLICT` / `PROMOTER_UNAVAILABLE`). Only accepted requests (409 `NOT_WAITING`); one whose day is over (today: once the shift ends) or no longer in the mission is expired (409 `EXPIRED`). Both promoters are told.",
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    body: swapDecisionBody,
    response: swapResponse,
  },
  async ({ user, params, body }) => decideSwap(user, params.id, body.approve),
);
