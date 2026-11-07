import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { candidateResponse, ownerResponse } from '@/lib/ai-interviews/schemas';
import { getForOwner, getMine } from '@/lib/ai-interviews/service';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  {
    summary: 'One recorded interview',
    description: 'The agent gets their own progress; the project manager who owns the offer gets the questions, transcripts and analysis. 404 otherwise.',
    access: [Role.SALES_PROMOTER, Role.PROJECT_MANAGER],
    params: idParams,
    response: z.union([candidateResponse, ownerResponse]),
  },
  async ({ user, params }) => (user.role === Role.SALES_PROMOTER ? getMine(user, params.id) : getForOwner(user, params.id)),
);
