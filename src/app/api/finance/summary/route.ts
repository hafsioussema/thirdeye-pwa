import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { financeSummaryResponse } from '@/lib/finance/schemas';
import { syncCampaignFinance } from '@/lib/finance/campaign-sync';
import { getFinanceSummary } from '@/lib/finance/service';

export const GET = route(
  {
    summary: 'Get financial summary and KPIs',
    description: 'Returns aggregated finance data including total allocated, expenses, income, remaining balance, region breakdown, team breakdown, and category breakdown.',
    access: [Role.COMPANY, Role.ADMIN],
    response: financeSummaryResponse,
  },
  async ({ user }) => {
    await syncCampaignFinance(user.id); // campaign budgets and expenses are part of the picture
    return getFinanceSummary(user);
  },
);
