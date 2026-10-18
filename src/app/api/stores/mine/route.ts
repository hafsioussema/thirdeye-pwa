import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { storeResponse, updateStoreBody } from '@/lib/spaces/schemas';
import { getOrCreateStoreForUser, updateStore } from '@/lib/spaces/service';

export const GET = route(
  {
    summary: 'Get store profile of caller',
    description: 'Returns the store profile belonging to the logged-in Hypermarket owner.',
    access: [Role.HYPERMARKET, Role.COMPANY, Role.ADMIN],
    response: storeResponse,
  },
  async ({ user }) => getOrCreateStoreForUser(user),
);

export const PUT = route(
  {
    summary: 'Update store profile of caller',
    description: 'Updates address, location, opening hours and contact details of the hypermarket.',
    access: [Role.HYPERMARKET, Role.COMPANY, Role.ADMIN],
    body: updateStoreBody,
    response: storeResponse,
  },
  async ({ user, body }) => updateStore(user, body),
);
