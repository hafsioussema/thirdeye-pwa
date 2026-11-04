import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route, created } from '@/lib/http/route';
import { createCategorySchema, categoryResponse } from '@/lib/finance/schemas';
import { listCategories, createCategory } from '@/lib/finance/service';

export const GET = route(
  {
    summary: 'List expense categories',
    description: 'Returns all system default categories and custom company categories.',
    access: [Role.COMPANY, Role.ADMIN, Role.PROJECT_MANAGER],
    response: z.array(categoryResponse),
  },
  async ({ user }) => listCategories(user),
);

export const POST = route(
  {
    summary: 'Create a custom expense category',
    description: 'Creates a custom expense category scoped to the caller.',
    access: [Role.COMPANY, Role.ADMIN],
    body: createCategorySchema,
    response: categoryResponse,
  },
  async ({ user, body }) => created(await createCategory(user, body)),
);
