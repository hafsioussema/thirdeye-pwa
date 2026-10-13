// Every documented route module and its URL. Add new route files here (test/routes.test.ts fails if one is missing).
// openapi.json and docs are left out on purpose: they are generated from this list.
import * as health from '@/app/api/health/route';
import * as register from '@/app/api/auth/register/route';
import * as login from '@/app/api/auth/login/route';
import * as refresh from '@/app/api/auth/refresh/route';
import * as logout from '@/app/api/auth/logout/route';
import * as logoutAll from '@/app/api/auth/logout-all/route';
import * as changePassword from '@/app/api/auth/change-password/route';
import * as users from '@/app/api/users/route';
import * as usersMe from '@/app/api/users/me/route';
import * as usersMeProfile from '@/app/api/users/me/profile/route';
import * as usersHire from '@/app/api/users/[id]/hire/route';
import * as usersDeactivate from '@/app/api/users/[id]/deactivate/route';

export const registry: { path: string; module: Record<string, unknown> }[] = [
  { path: '/api/health', module: health },
  { path: '/api/auth/register', module: register },
  { path: '/api/auth/login', module: login },
  { path: '/api/auth/refresh', module: refresh },
  { path: '/api/auth/logout', module: logout },
  { path: '/api/auth/logout-all', module: logoutAll },
  { path: '/api/auth/change-password', module: changePassword },
  { path: '/api/users', module: users },
  { path: '/api/users/me', module: usersMe },
  { path: '/api/users/me/profile', module: usersMeProfile },
  { path: '/api/users/[id]/hire', module: usersHire },
  { path: '/api/users/[id]/deactivate', module: usersDeactivate },
];
