import { Role } from '@/lib/auth/roles';
import { checkExpense } from '@/lib/campaigns/expenses';
import { checkExpenseBody, expenseCheckResponse } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Check an expense for warnings before saving it',
    description:
      'Nothing is written. Warns of a look-alike already on the campaign (same invoice number, or same amount within a day) and of an amount over 3 times the brand\'s median in that category (once it has 3 expenses there). Warnings never block: the brand saves anyway if it confirms. When editing, pass `expenseId` so the expense is not compared with itself.',
    access: [Role.COMPANY],
    params: idParams,
    body: checkExpenseBody,
    response: expenseCheckResponse,
  },
  async ({ user, params, body }) => checkExpense(user, params.id, body),
);
