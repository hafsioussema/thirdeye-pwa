import { Role } from '@/lib/auth/roles';
import { verifyContract } from '@/lib/campaigns/contracts';
import { contractParams, contractVerificationResponse } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: 'Check a stand contract against the blockchain',
    description:
      'Hashes the stored PDF again (SHA-256) and compares it, the signatures and the wallets with the rental\'s own StandAgreement contract. Read-only, no gas. ' +
      '409 `CONTRACT_NOT_REGISTERED` before the first signature; 503 `CONTRACTS_DISABLED`; 502 `CHAIN_FAILED`. Limited to 20 per minute.',
    access: [Role.COMPANY, Role.HYPERMARKET], // the two parties
    limit: { name: 'contract-verify', max: 20, windowSec: 60 },
    params: contractParams,
    response: contractVerificationResponse,
  },
  async ({ user, params }) => verifyContract(user, params.id, params.contractId),
);
