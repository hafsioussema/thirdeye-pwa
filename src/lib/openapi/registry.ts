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
import * as teamsMe from '@/app/api/teams/me/route';
import * as teamsAvailable from '@/app/api/teams/available-promoters/route';
import * as teamsAssignments from '@/app/api/teams/assignments/route';
import * as teamsAssignmentEnd from '@/app/api/teams/assignments/[id]/end/route';
import * as teamsAssignmentReplace from '@/app/api/teams/assignments/[id]/replace/route';
import * as teamsAssignmentSpot from '@/app/api/teams/assignments/[id]/spot/route';
import * as teamsInspections from '@/app/api/teams/inspections/route';
import * as stores from '@/app/api/stores/route';
import * as storesSearch from '@/app/api/stores/search/route';
import * as storeById from '@/app/api/stores/[id]/route';
import * as storeScan from '@/app/api/stores/[id]/scan/route';
import * as storeScanToken from '@/app/api/stores/[id]/scan/token/route';
import * as storeScanSettings from '@/app/api/stores/[id]/scan/settings/route';
import * as storeScanFile from '@/app/api/stores/[id]/scan/file/[name]/route';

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
  { path: '/api/teams/me', module: teamsMe },
  { path: '/api/teams/available-promoters', module: teamsAvailable },
  { path: '/api/teams/assignments', module: teamsAssignments },
  { path: '/api/teams/assignments/[id]/end', module: teamsAssignmentEnd },
  { path: '/api/teams/assignments/[id]/replace', module: teamsAssignmentReplace },
  { path: '/api/teams/assignments/[id]/spot', module: teamsAssignmentSpot },
  { path: '/api/teams/inspections', module: teamsInspections },
  { path: '/api/stores', module: stores },
  { path: '/api/stores/search', module: storesSearch },
  { path: '/api/stores/[id]', module: storeById },
  { path: '/api/stores/[id]/scan', module: storeScan },
  { path: '/api/stores/[id]/scan/token', module: storeScanToken },
  { path: '/api/stores/[id]/scan/settings', module: storeScanSettings },
  { path: '/api/stores/[id]/scan/file/[name]', module: storeScanFile },
];
