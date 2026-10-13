import { Role } from '@/lib/auth/roles';
import { created, route } from '@/lib/http/route';
import { createUserBody, listUsersQuery, userResponse } from '@/lib/users/schemas';
import { adminCreate, listUsers } from '@/lib/users/service';
import { z } from 'zod';

export const GET = route(
  {
    summary: 'List users (max 100)',
    description:
      'ADMIN sees everyone; HR_MANAGER sees only PROJECT_MANAGER / SALES_PROMOTER (a `role` filter can never widen that). `hired=false` lists applicants.',
    access: [Role.ADMIN, Role.HR_MANAGER],
    query: listUsersQuery,
    response: z.array(userResponse),
  },
  async ({ user, query }) => listUsers(user, query),
);

export const POST = route(
  {
    summary: 'Create an ADMIN / HYPERMARKET / HR_MANAGER account',
    description: 'The password is temporary: the user must change it before doing anything else (`mustChangePassword`). 409 if the email exists.',
    access: [Role.ADMIN],
    body: createUserBody,
    response: userResponse,
    status: 201,
  },
  async ({ user, body }) => created(await adminCreate(body, user)),
);
