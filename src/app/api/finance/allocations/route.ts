import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route, created } from '@/lib/http/route';
import { createAllocationSchema, allocationResponse } from '@/lib/finance/schemas';
import { listAllocations, createAllocation } from '@/lib/finance/service';

const listQuery = z.object({
  type: z.string().optional(),
  region: z.string().optional(),
  teamName: z.string().optional(),
  status: z.string().optional(),
});

export const GET = route(
  {
    summary: 'List budget allocations',
    description: 'Lists all budget allocations by region, team, category or general scope.',
    access: [Role.COMPANY, Role.ADMIN, Role.PROJECT_MANAGER],
    query: listQuery,
    response: z.array(allocationResponse),
  },
  async ({ user, query }) => listAllocations(user, query),
);

export const POST = route(
  {
    summary: 'Create a budget allocation',
    description: 'Creates a budget envelope for a region, a team or a general campaign objective.',
    access: [Role.COMPANY, Role.ADMIN],
    body: createAllocationSchema,
    response: allocationResponse,
  },
  async ({ user, body }) => created(await createAllocation(user, body)),
);
