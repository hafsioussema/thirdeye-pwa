import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route, created } from '@/lib/http/route';
import { createTransactionSchema, transactionResponse } from '@/lib/finance/schemas';
import { syncCampaignFinance } from '@/lib/finance/campaign-sync';
import { listTransactions, createTransaction } from '@/lib/finance/service';

const listTransactionsQuery = z.object({
  allocationId: z.string().optional(),
  campaignId: z.string().optional(),
  category: z.string().optional(),
  type: z.string().optional(),
  region: z.string().optional(),
  teamName: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  limit: z.coerce.number().optional(),
});

export const GET = route(
  {
    summary: 'List financial transactions',
    description: 'Lists income and expense transactions with optional filters by region, team, category, date or allocation.',
    access: [Role.COMPANY, Role.ADMIN],
    query: listTransactionsQuery,
    response: z.array(transactionResponse),
  },
  async ({ user, query }) => {
    await syncCampaignFinance(user.id);
    return listTransactions(user, query);
  },
);

export const POST = route(
  {
    summary: 'Record a financial transaction',
    description: 'Records an expense or income entry. When associated with an allocation, automatically checks and triggers 80%, 90%, 100% threshold notifications.',
    access: [Role.COMPANY, Role.ADMIN],
    body: createTransactionSchema,
    response: transactionResponse,
  },
  async ({ user, body }) => created(await createTransaction(user, body)),
);
