import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { candidateResponse, startBody } from '@/lib/ai-interviews/schemas';
import { startInterview } from '@/lib/ai-interviews/service';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Start my recorded interview',
    description: 'The agent consents to the recording and to the AI analysis of what they say. 409 `EXPIRED` or `FINISHED`.',
    access: [Role.SALES_PROMOTER],
    params: idParams,
    body: startBody,
    response: candidateResponse,
  },
  async ({ user, params }) => startInterview(user, params.id),
);
