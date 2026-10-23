import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { profileParams, profileResponse } from '@/lib/profiles/schemas';
import { getProfile } from '@/lib/profiles/service';

export const GET = route(
  {
    summary: 'Get a professional profile',
    description: 'Admins can see all profiles; HR managers can see staff; project managers can see candidates who applied (not withdrawn) to their offers and every active sales promoter. Contacts (email, phone) visible to project managers only for ACCEPTED applications or promoters on their team now.',
    access: [Role.HR_MANAGER, Role.ADMIN, Role.PROJECT_MANAGER],
    params: profileParams,
    response: profileResponse,
  },
  async ({ user, params }) => getProfile(user, params.id),
);
