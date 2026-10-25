import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { evaluationBody, evaluationResponse } from '@/lib/teams/evaluation-schemas';
import { evaluateAssignment } from '@/lib/teams/service';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Evaluate a promoter after an assignment',
    description:
      "Once an assignment is over (finished, or ended early), its PM rates the promoter (1 to 5), says if they came, were on time and had incidents, and how many hours they worked. The promoter's stats are recomputed from all their evaluations and their career level follows. 409 NOT_OVER before the end, 409 ALREADY_EVALUATED for a second evaluation, 404 outside the caller's team.",
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    body: evaluationBody,
    response: evaluationResponse,
    status: 201,
  },
  async ({ user, params, body }) => created(await evaluateAssignment(user, params.id, body)),
);
