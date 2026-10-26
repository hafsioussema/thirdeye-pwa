import { Role } from '@/lib/auth/roles';
import { idParams } from '@/lib/engagement/schemas';
import { publishSurvey } from '@/lib/engagement/surveys';
import { route } from '@/lib/http/route';

export const POST = route(
  { summary: 'Publish a draft survey', description: 'Validates the structure (question ids, options, conditions) then freezes this version.', access: [Role.COMPANY], params: idParams },
  async ({ user, params }) => publishSurvey(user, params.id),
);
