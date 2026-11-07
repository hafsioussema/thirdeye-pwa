import { Role } from '@/lib/auth/roles';
import { syncCampaignFinance } from '@/lib/finance/campaign-sync';
import { allocationResponse, annualBudgetSchema } from '@/lib/finance/schemas';
import { setAnnualBudget } from '@/lib/finance/service';
import { route } from '@/lib/http/route';

export const PUT = route(
  {
    summary: 'Set the annual budget',
    description:
      "The company's budget for a calendar year, created on first use. Every validated expense of that year counts against it, campaign spending included, with threshold alerts (80/90/100 % by default). Campaigns draw from it; replaces the envelopes per region, team or category.",
    access: [Role.COMPANY, Role.ADMIN],
    body: annualBudgetSchema,
    response: allocationResponse,
  },
  async ({ user, body }) => {
    await syncCampaignFinance(user.id); // campaign spending is up to date before the first threshold check
    return setAnnualBudget(user, body);
  },
);
