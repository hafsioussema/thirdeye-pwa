import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { ownerResponse } from '@/lib/ai-interviews/schemas';
import { reanalyzeInterview } from '@/lib/ai-interviews/service';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Run the analysis of a recorded interview again',
    description:
      'After a failure (network, quota, AI unavailable): recordings not yet transcribed by Whisper are transcribed from storage, then the answers are analysed. ' +
      'For the project manager who owns the offer. 404 otherwise, 409 `NOT_FINISHED` or `ALREADY_ANALYZED` (complete AI analysis, nothing to redo).',
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    response: ownerResponse,
  },
  async ({ user, params }) => reanalyzeInterview(user, params.id),
);
