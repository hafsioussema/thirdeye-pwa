import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { profilePatchBody, profileResponse } from '@/lib/profiles/schemas';
import { getOwnProfile, updateOwnProfile } from '@/lib/profiles/service';

export const GET = route(
  {
    summary: 'Own professional profile',
    description: 'Read the professional profile and derived career stats. Applicants may use this self-service route.',
    access: [Role.PROJECT_MANAGER, Role.SALES_PROMOTER],
    allowRestricted: true,
    response: profileResponse,
  },
  async ({ user }) => getOwnProfile(user),
);

export const PATCH = route(
  {
    summary: 'Edit own professional profile',
    description: 'Updates editable profile fields and active Skill references. Server-derived fields are rejected.',
    access: [Role.PROJECT_MANAGER, Role.SALES_PROMOTER],
    allowRestricted: true,
    body: profilePatchBody,
    response: profileResponse,
  },
  async ({ user, body }) => updateOwnProfile(user, body),
);
