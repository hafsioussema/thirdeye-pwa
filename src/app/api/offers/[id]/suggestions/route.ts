import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';
import { suggestionsResponse } from '@/lib/applications/schemas';
import { suggestCandidates } from '@/lib/offers/service';

export const GET = route(
  {
    summary: 'Get candidate suggestions for an offer',
    description:
      'Returns matching candidates who have not applied yet. Applies hard filters, computes scores, sorted by score descending. Max 20 results. Contacts are masked. Owner only.',
    access: [Role.PROJECT_MANAGER, Role.HR_MANAGER],
    params: idParams,
    response: suggestionsResponse,
  },
  async ({ user, params }) => suggestCandidates(user, params.id),
);
