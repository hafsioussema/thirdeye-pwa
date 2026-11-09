import { Role } from '@/lib/auth/roles';
import { listSessionsQuery, sessionBody } from '@/lib/engagement/schemas';
import { createSession, listSessions, mySessions } from '@/lib/engagement/sessions';
import { created, route } from '@/lib/http/route';

const STAFF = [Role.COMPANY, Role.SALES_PROMOTER, Role.PROJECT_MANAGER, Role.HYPERMARKET] as const;

export const GET = route(
  {
    summary: 'List engagement sessions',
    description:
      'A brand gets its own sessions with full detail (`scope: "owner"`). A promoter, project manager or hypermarket only gets the sessions they were explicitly granted, as a minimal briefing with operational counters (`scope: "granted"`).',
    access: STAFF,
    query: listSessionsQuery,
  },
  async ({ user, query }) => (user.role === Role.COMPANY ? { scope: 'owner' as const, items: await listSessions(user, query) } : { scope: 'granted' as const, items: await mySessions(user) }),
);

export const POST = route(
  {
    summary: 'Create an engagement session (draft)',
    description:
      "Anchored on the campaign's ACCEPTED stand booking; the promoter is the e-mail of an existing hired promoter (404 for anything else, so the form cannot probe accounts). " +
      'The session must fit the booked period and use a PUBLISHED survey version (pinned) of the same campaign.',
    access: [Role.COMPANY],
    body: sessionBody,
    status: 201,
    limit: { name: 'engagement-session-create', max: 60, windowSec: 60 },
  },
  async ({ user, body }) => created(await createSession(user, body)),
);
