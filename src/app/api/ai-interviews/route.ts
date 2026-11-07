import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { inviteBody, offerQuery, ownerListResponse, ownerResponse } from '@/lib/ai-interviews/schemas';
import { inviteAiInterview, listForOffer } from '@/lib/ai-interviews/service';

export const POST = route(
  {
    summary: 'Invite an applicant to a recorded interview with AI questions',
    description:
      'The owner of the offer invites an APPLIED or SHORTLISTED applicant, with the questions they reviewed (see /api/ai-interviews/questions), ' +
      'or three AI questions written now (question bank when AI is off). ' +
      'The agent has three days, never past the start of the mission, and is notified. 404 not your offer, 409 `INVALID_STATUS` or `ALREADY_INVITED`.',
    access: [Role.PROJECT_MANAGER],
    body: inviteBody,
    response: ownerResponse,
    status: 201,
  },
  async ({ user, body }) => created(await inviteAiInterview(user, body.applicationId, body.questions)),
);

export const GET = route(
  {
    summary: "Recorded interviews of one of my offers",
    description: 'Questions, transcripts and AI analysis, newest first. 404 when the offer is not yours.',
    access: [Role.PROJECT_MANAGER],
    query: offerQuery,
    response: ownerListResponse,
  },
  async ({ user, query }) => listForOffer(user, query.offerId),
);
