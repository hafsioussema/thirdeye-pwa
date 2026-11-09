import { Role } from '@/lib/auth/roles';
import { idParams, surveyPatch } from '@/lib/engagement/schemas';
import { deleteSurvey, surveyDetail, updateSurvey } from '@/lib/engagement/surveys';
import { noContent, route } from '@/lib/http/route';

export const GET = route(
  { summary: 'Inspect one survey version', access: [Role.COMPANY], params: idParams },
  async ({ user, params }) => surveyDetail(user, params.id),
);

export const PATCH = route(
  {
    summary: 'Edit a draft survey',
    description: 'Only a draft can be edited (409 SURVEY_IMMUTABLE otherwise): published versions are immutable, use /revise to start the next draft.',
    access: [Role.COMPANY],
    params: idParams,
    body: surveyPatch,
  },
  async ({ user, params, body }) => updateSurvey(user, params.id, body),
);

export const DELETE = route(
  { summary: 'Delete an unused draft survey', description: 'Published or archived versions are never deleted (409 SURVEY_NOT_DELETABLE): responses keep the exact version they answered.', access: [Role.COMPANY], params: idParams, status: 204 },
  async ({ user, params }) => {
    await deleteSurvey(user, params.id);
    return noContent();
  },
);
