import { Role } from '@/lib/auth/roles';
import { route, noContent } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';
import { updateCategorySchema, categoryResponse } from '@/lib/finance/schemas';
import { updateCategory, deleteCategory } from '@/lib/finance/service';

export const PUT = route(
  {
    summary: 'Update custom expense category',
    description: 'Modifies an existing custom category. System categories cannot be modified.',
    access: [Role.COMPANY, Role.ADMIN],
    params: idParams,
    body: updateCategorySchema,
    response: categoryResponse,
  },
  async ({ user, params, body }) => updateCategory(user, params.id, body),
);

export const DELETE = route(
  {
    summary: 'Delete custom expense category',
    description: 'Deletes a custom category if it has no associated transactions.',
    access: [Role.COMPANY, Role.ADMIN],
    params: idParams,
  },
  async ({ user, params }) => {
    await deleteCategory(user, params.id);
    return noContent();
  },
);
