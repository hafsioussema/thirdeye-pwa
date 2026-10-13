import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { updateProfileBody, userResponse } from '@/lib/users/schemas';
import { updateProfile } from '@/lib/users/service';

export const PATCH = route(
  {
    summary: 'Edit own profile',
    description: 'Also while still an applicant. Only name, phone, bio and skills are accepted; any other field is a 400.',
    access: [Role.PROJECT_MANAGER, Role.SALES_PROMOTER],
    allowRestricted: true,
    body: updateProfileBody,
    response: userResponse,
  },
  async ({ user, body }) => updateProfile(user, body),
);
