import { Role } from '@/lib/auth/roles';
import { getBudget } from '@/lib/campaigns/expenses';
import { budgetResponse } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  {
    summary: "A campaign's budget: planned, spent, remaining, split per category, expenses",
    description: "Amounts in TND. `alert` is `warning` from 80 % of the budget and `over` past it. 404 for anything that is not the caller's.",
    access: [Role.COMPANY],
    params: idParams,
    response: budgetResponse,
  },
  async ({ user, params }) => getBudget(user, params.id),
);
