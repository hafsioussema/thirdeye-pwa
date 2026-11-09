import { Role } from '@/lib/auth/roles';
import { getContract } from '@/lib/campaigns/contracts';
import { contractParams, contractResponse } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: 'One stand contract',
    description: 'Terms, status, the PDF hash (what both parties sign) and the Sepolia transactions once signed.',
    access: [Role.COMPANY, Role.HYPERMARKET], // the two parties
    params: contractParams,
    response: contractResponse,
  },
  async ({ user, params }) => getContract(user, params.id, params.contractId),
);
