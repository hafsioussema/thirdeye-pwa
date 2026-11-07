import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { createInterviewBody, interviewListResponse, interviewQuery, interviewResponse } from '@/lib/interviews/schemas';
import { listInterviews, scheduleInterview } from '@/lib/interviews/service';

export const POST = route(
  {
    summary: 'Schedule an online interview with a project manager applicant',
    description:
      'HR picks the date and duration; without meetUrl the app makes a Jitsi Meet room. The candidate is notified and sees the link on /profil. 404 not a project manager, 409 already hired, 400 date in the past or more than a year ahead.',
    access: [Role.HR_MANAGER],
    body: createInterviewBody,
    response: interviewResponse,
    status: 201,
  },
  async ({ user, body }) => created(await scheduleInterview(user, body)),
);

export const GET = route(
  {
    summary: 'List online interviews',
    description: 'Every interview, newest first (200 at most); candidateId narrows it to one applicant.',
    access: [Role.HR_MANAGER],
    query: interviewQuery,
    response: interviewListResponse,
  },
  async ({ query }) => listInterviews(query),
);
