import { Role } from '@/lib/auth/roles';
import { idParams } from '@/lib/engagement/schemas';
import { participationPath, rotateLink } from '@/lib/engagement/sessions';
import { route } from '@/lib/http/route';

const OPERATORS = [Role.COMPANY, Role.SALES_PROMOTER, Role.PROJECT_MANAGER] as const;

export const GET = route(
  { summary: 'The participation link of a session (to show as a QR)', access: OPERATORS, params: idParams },
  async ({ user, params }) => ({ participationPath: await participationPath(user, params.id) }),
);

export const POST = route(
  { summary: 'Rotate the participation link', description: 'Every previously printed or displayed QR of this session stops working immediately.', access: [Role.COMPANY], params: idParams },
  async ({ user, params }) => rotateLink(user, params.id),
);
