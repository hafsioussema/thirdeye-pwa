import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { interviewListResponse } from '@/lib/interviews/schemas';
import { listMyInterviews } from '@/lib/interviews/service';

export const GET = route(
  {
    summary: 'My upcoming online interviews',
    description: 'For a project manager applicant: scheduled interviews still to come, soonest first, with the meeting link.',
    access: [Role.PROJECT_MANAGER],
    // Self-service: the applicant is not hired yet, the interview is how they get hired.
    allowRestricted: true,
    response: interviewListResponse,
  },
  async ({ user }) => listMyInterviews(user),
);
