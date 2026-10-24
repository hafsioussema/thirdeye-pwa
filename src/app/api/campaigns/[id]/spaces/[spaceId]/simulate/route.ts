import { Role } from '@/lib/auth/roles';
import { simulateBody, spaceParams, spaceResponse } from '@/lib/campaigns/schemas';
import { simulateDecision } from '@/lib/campaigns/spaces';
import { route } from '@/lib/http/route';

// Sample marketplace only (404 once the real one is bound): delete with sample-marketplace.ts.
export const POST = route(
  {
    summary: "Play the hypermarket's answer (sample data)",
    access: [Role.COMPANY],
    params: spaceParams,
    body: simulateBody,
    response: spaceResponse,
    hidden: true,
  },
  async ({ user, params, body }) => simulateDecision(user, params.id, params.spaceId, body.decision),
);
