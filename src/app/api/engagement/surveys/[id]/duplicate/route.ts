import { Role } from '@/lib/auth/roles';
import { idParams } from '@/lib/engagement/schemas';
import { duplicateSurvey } from '@/lib/engagement/surveys';
import { route } from '@/lib/http/route';

export const POST = route(
  { summary: 'Duplicate a survey as a new draft', description: 'A new survey (new series), version 1.', access: [Role.COMPANY], params: idParams },
  async ({ user, params }) => duplicateSurvey(user, params.id),
);
