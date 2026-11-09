import { Role } from '@/lib/auth/roles';
import { getRun } from '@/lib/engagement/ai/analyst';
import { idParams } from '@/lib/engagement/schemas';
import { route } from '@/lib/http/route';

export const GET = route({ summary: 'One AI analyst run (tool activity and report)', access: [Role.COMPANY], params: idParams }, async ({ user, params }) => getRun(user, params.id));
