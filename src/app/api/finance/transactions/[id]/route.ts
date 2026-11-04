import { Role } from '@/lib/auth/roles';
import { route, noContent } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';
import { updateTransactionSchema, transactionResponse } from '@/lib/finance/schemas';
import { getTransaction, updateTransaction, deleteTransaction } from '@/lib/finance/service';

export const GET = route(
  {
    summary: 'Get transaction details',
    description: 'Returns transaction info including category, amount, payment method and receipt status.',
    access: [Role.COMPANY, Role.ADMIN, Role.PROJECT_MANAGER],
    params: idParams,
    response: transactionResponse,
  },
  async ({ user, params }) => getTransaction(user, params.id),
);

export const PUT = route(
  {
    summary: 'Update financial transaction',
    description: 'Modifies an existing transaction and updates linked allocation thresholds.',
    access: [Role.COMPANY, Role.ADMIN],
    params: idParams,
    body: updateTransactionSchema,
    response: transactionResponse,
  },
  async ({ user, params, body }) => updateTransaction(user, params.id, body),
);

export const DELETE = route(
  {
    summary: 'Delete financial transaction',
    description: 'Removes a transaction, cleans up attached receipt files and recalculates allocation budgets.',
    access: [Role.COMPANY, Role.ADMIN],
    params: idParams,
  },
  async ({ user, params }) => {
    await deleteTransaction(user, params.id);
    return noContent();
  },
);
