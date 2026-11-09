import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { previewBody, previewResponse } from '@/lib/ai-interviews/schemas';
import { previewQuestions } from '@/lib/ai-interviews/service';

export const POST = route(
  {
    summary: 'Draft the questions of an AI video interview',
    description:
      'Three questions written by AI from the offer, for the project manager to read and edit before inviting. Nothing is saved and the agent is ' +
      'not told. Same checks as the invitation: 404 not your offer, 409 `INVALID_STATUS` or `ALREADY_INVITED`.',
    access: [Role.PROJECT_MANAGER],
    body: previewBody,
    response: previewResponse,
  },
  async ({ user, body }) => previewQuestions(user, body.applicationId),
);
