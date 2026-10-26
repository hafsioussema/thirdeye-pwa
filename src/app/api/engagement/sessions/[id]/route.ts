import { Role } from '@/lib/auth/roles';
import { idParams, sessionPatch } from '@/lib/engagement/schemas';
import { deleteSession, sessionDetail, updateSession } from '@/lib/engagement/sessions';
import { noContent, route } from '@/lib/http/route';

export const GET = route(
  {
    summary: 'Inspect one session',
    description: 'The brand gets the full session (`owner`). A granted user gets a briefing (`briefing`) and, with the `operate` permission, the participation path to show as a QR.',
    access: [Role.COMPANY, Role.SALES_PROMOTER, Role.PROJECT_MANAGER, Role.HYPERMARKET],
    params: idParams,
  },
  async ({ user, params }) => sessionDetail(user, params.id),
);

export const PATCH = route(
  {
    summary: 'Edit a session',
    description: 'A draft is fully editable. Scheduled, live or paused sessions only accept a new name or target. Closed or archived ones are read-only (409 SESSION_LOCKED).',
    access: [Role.COMPANY],
    params: idParams,
    body: sessionPatch,
  },
  async ({ user, params, body }) => updateSession(user, params.id, body),
);

export const DELETE = route(
  { summary: 'Delete an unused draft session', access: [Role.COMPANY], params: idParams, status: 204 },
  async ({ user, params }) => {
    await deleteSession(user, params.id);
    return noContent();
  },
);
