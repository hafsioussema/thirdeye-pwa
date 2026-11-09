import { Role } from '@/lib/auth/roles';
import { dismissProposal } from '@/lib/engagement/ai/proposals';
import { idParams } from '@/lib/engagement/schemas';
import { route } from '@/lib/http/route';

export const POST = route({ summary: 'Dismiss a suggestion', access: [Role.COMPANY], params: idParams }, async ({ user, params }) => dismissProposal(user, params.id));
