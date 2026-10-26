import { Role } from '@/lib/auth/roles';
import { listSurveysQuery, surveyBody } from '@/lib/engagement/schemas';
import { createSurvey, listSurveys } from '@/lib/engagement/surveys';
import { created, route } from '@/lib/http/route';

export const GET = route(
  { summary: "List the brand's customer surveys", description: 'One row per survey (series), showing its latest version.', access: [Role.COMPANY], query: listSurveysQuery },
  async ({ user, query }) => listSurveys(user, query),
);

export const POST = route(
  {
    summary: 'Create a customer survey (draft, version 1)',
    description: 'Questions are rating (1 to 5), single choice, multiple choice or text, each with a stable id and an optional condition on an earlier question. Publishing validates the structure.',
    access: [Role.COMPANY],
    body: surveyBody,
    status: 201,
  },
  async ({ user, body }) => created(await createSurvey(user, body)),
);
