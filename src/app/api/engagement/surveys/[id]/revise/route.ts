import { Role } from '@/lib/auth/roles';
import { idParams } from '@/lib/engagement/schemas';
import { reviseSurvey } from '@/lib/engagement/surveys';
import { route } from '@/lib/http/route';

export const POST = route(
  { summary: 'Start the next draft version of a published survey', description: 'Returns the existing draft of the series when there is one.', access: [Role.COMPANY], params: idParams },
  async ({ user, params }) => reviseSurvey(user, params.id),
);
