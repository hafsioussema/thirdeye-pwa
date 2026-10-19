import { Role } from '@/lib/auth/roles';
import { addExpense } from '@/lib/campaigns/expenses';
import { budgetResponse, createExpenseBody } from '@/lib/campaigns/schemas';
import { created, route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Add an expense to a campaign',
    description:
      'Amount in TND, spent today or earlier. Going over the budget is allowed and shows as `alert: over`. 409 `CAMPAIGN_ARCHIVED` on an archived campaign. Returns the new budget picture.',
    access: [Role.COMPANY],
    params: idParams,
    body: createExpenseBody,
    response: budgetResponse,
    status: 201,
  },
  async ({ user, params, body }) => created(await addExpense(user, params.id, body)),
);
