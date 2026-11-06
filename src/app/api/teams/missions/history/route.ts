import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { myHistory } from '@/lib/teams/presence';
import { myHistoryResponse } from '@/lib/teams/schemas';

export const GET = route(
  {
    summary: 'My attendance record',
    description: "The calling Sales Promoter's last 30 days (on time, late, absent, hours worked), their level and their last evaluations: what their project managers see of them.",
    access: [Role.SALES_PROMOTER],
    response: myHistoryResponse,
  },
  async ({ user }) => myHistory(user),
);
