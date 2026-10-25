import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { storeResponse } from '@/lib/stores/schemas';
import { listStores } from '@/lib/stores/service';

export const GET = route(
  {
    summary: 'The shared store catalog',
    description: 'Every store any Project Manager added from the map, by name, with its 3D scan when there is one. Teams and visits are not part of it.',
    access: [Role.PROJECT_MANAGER],
    response: z.array(storeResponse),
  },
  async ({ user }) => listStores(user),
);
