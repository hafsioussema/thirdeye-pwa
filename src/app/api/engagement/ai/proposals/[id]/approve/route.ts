import { Role } from '@/lib/auth/roles';
import { approveProposal } from '@/lib/engagement/ai/proposals';
import { idParams } from '@/lib/engagement/schemas';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Accept a suggestion into an editable DRAFT',
    description: 'Re-checks the current state first (409 PROPOSAL_STALE when the target moved on). Creates a draft survey version or a new draft offer; never publishes or edits anything live.',
    access: [Role.COMPANY],
    params: idParams,
  },
  async ({ user, params }) => approveProposal(user, params.id),
);
