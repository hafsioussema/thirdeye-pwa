import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { financeSummaryResponse } from '@/lib/finance/schemas';
import { getFinanceSummary } from '@/lib/finance/service';

export const GET = route(
  {
    summary: 'Get financial summary and KPIs',
    description: 'Returns aggregated finance data including total allocated, expenses, income, remaining balance, region breakdown, team breakdown, and category breakdown.',
    access: [Role.COMPANY, Role.ADMIN, Role.PROJECT_MANAGER],
    response: financeSummaryResponse,
  },
  async ({ user }) => getFinanceSummary(user),
);
