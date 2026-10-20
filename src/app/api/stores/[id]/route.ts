import { Role } from '@/lib/auth/roles';
import { noContent, route } from '@/lib/http/route';
import { deleteStore } from '@/lib/stores/service';
import { idParams } from '@/lib/users/schemas';

export const DELETE = route(
  {
    summary: 'Remove a store from the catalog',
    description: 'Only the Project Manager who added it (404 for anyone else). Its scan file and stand logos are removed too; assignments keep their store name and pin.',
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    status: 204,
  },
  async ({ user, params }) => {
    await deleteStore(user, params.id);
    return noContent();
  },
);
