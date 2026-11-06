import { Role } from '@/lib/auth/roles';
import { signContract } from '@/lib/campaigns/contracts';
import { contractParams, contractResponse, signContractBody } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Sign a stand contract (brand or hypermarket)',
    description:
      "Takes the caller's EIP-712 signature (made in MetaMask with the wallet linked to their account), checks it, registers the contract on Sepolia at the first signature (with both parties' wallets) and relays the signature (the app pays the gas; takes a few seconds). Each party signs for itself. " +
      '409 `CONTRACT_NOT_READY`, `CONTRACT_CANCELLED`, `CONTRACT_EXPIRED`, `ALREADY_SIGNED`, `WALLET_NOT_LINKED`, `WALLET_MISMATCH` or `SAME_WALLET`; 400 for a wrong signature. Signing before the other party has a wallet keeps the signature and relays it once that party signs; 503 `CONTRACTS_DISABLED`; 502 `CHAIN_FAILED`. Limited to 5 per minute.',
    access: [Role.COMPANY, Role.HYPERMARKET], // the two parties
    limit: { name: 'contract-sign', max: 5, windowSec: 60 },
    params: contractParams,
    body: signContractBody,
    response: contractResponse,
  },
  async ({ user, params, body }) => signContract(user, params.id, params.contractId, body.wallet, body.signature as `0x${string}`),
);
