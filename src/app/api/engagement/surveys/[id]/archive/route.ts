import { Role } from '@/lib/auth/roles';
import { idParams } from '@/lib/engagement/schemas';
import { archiveSurvey } from '@/lib/engagement/surveys';
import { route } from '@/lib/http/route';

export const POST = route(
  { summary: 'Archive a published survey version', description: 'Refused (409 SURVEY_IN_USE) while an unfinished session uses this version.', access: [Role.COMPANY], params: idParams },
  async ({ user, params }) => archiveSurvey(user, params.id),
);
