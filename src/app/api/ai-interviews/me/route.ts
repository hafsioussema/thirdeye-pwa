import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { candidateListResponse } from '@/lib/ai-interviews/schemas';
import { listMine } from '@/lib/ai-interviews/service';

export const GET = route(
  {
    summary: 'My recorded interviews',
    description: 'For a field agent: interviews to take or taken, with the deadline. Never the questions in advance nor the analysis.',
    access: [Role.SALES_PROMOTER],
    response: candidateListResponse,
  },
  async ({ user }) => listMine(user),
);
