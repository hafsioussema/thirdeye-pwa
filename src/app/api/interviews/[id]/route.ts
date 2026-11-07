import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { interviewResponse, updateInterviewBody } from '@/lib/interviews/schemas';
import { updateInterview } from '@/lib/interviews/service';
import { idParams } from '@/lib/users/schemas';

export const PATCH = route(
  {
    summary: 'Move, edit, close or cancel an online interview',
    description:
      'Moving it (date, duration or link) notifies the candidate again; status CANCELLED tells them it is off. 409 once it is DONE or CANCELLED.',
    access: [Role.HR_MANAGER],
    params: idParams,
    body: updateInterviewBody,
    response: interviewResponse,
  },
  async ({ user, params, body }) => updateInterview(user, params.id, body),
);
