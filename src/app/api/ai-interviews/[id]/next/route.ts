import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { questionResponse } from '@/lib/ai-interviews/schemas';
import { nextQuestion } from '@/lib/ai-interviews/service';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Open the next question',
    description:
      'Reveals the next question and starts its timers (thinking, then answering), or gives back the open one with the time already spent. ' +
      'A question left past its time is closed with no answer. `done` once every question is answered. 409 `NOT_STARTED`, `EXPIRED`, `FINISHED`.',
    access: [Role.SALES_PROMOTER],
    params: idParams,
    response: questionResponse,
  },
  async ({ user, params }) => nextQuestion(user, params.id),
);
