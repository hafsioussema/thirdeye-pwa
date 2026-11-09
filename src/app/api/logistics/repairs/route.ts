import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { listRepairs } from '@/lib/logistics/repairs';
import { repairResponse } from '@/lib/logistics/schemas';

export const GET = route(
  { summary: "The brand's repair files, latest first", access: [Role.COMPANY], response: z.array(repairResponse) },
  async ({ user }) => listRepairs(user),
);
