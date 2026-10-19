import { Role } from '@/lib/auth/roles';
import { deleteExpense, updateExpense } from '@/lib/campaigns/expenses';
import { budgetResponse, expenseParams, updateExpenseBody } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const PATCH = route(
  {
    summary: 'Edit an expense',
    description: 'Any subset of the fields; `reference: null` clears it. 409 `CAMPAIGN_ARCHIVED` on an archived campaign. Returns the new budget picture.',
    access: [Role.COMPANY],
    params: expenseParams,
    body: updateExpenseBody,
    response: budgetResponse,
  },
  async ({ user, params, body }) => updateExpense(user, params.id, params.expenseId, body),
);

export const DELETE = route(
  {
    summary: 'Delete an expense',
    description: '409 `CAMPAIGN_ARCHIVED` on an archived campaign. Returns the new budget picture.',
    access: [Role.COMPANY],
    params: expenseParams,
    response: budgetResponse,
  },
  async ({ user, params }) => deleteExpense(user, params.id, params.expenseId),
);
