import { Role } from '@/lib/auth/roles';
import { signContract } from '@/lib/campaigns/contracts';
import { contractParams, contractResponse, signContractBody } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Sign a stand contract with the brand wallet',
    description:
      "Takes the brand's EIP-712 signature (made in MetaMask), checks it, registers the contract on Sepolia at the first signature and relays the signature (the app pays the gas; takes a few seconds). " +
      '409 `CONTRACT_NOT_READY`, `CONTRACT_CANCELLED`, `ALREADY_SIGNED`, `WALLET_MISMATCH` or `HYPERMARKET_NO_WALLET`; 400 for a wrong signature; 503 `CONTRACTS_DISABLED`; 502 `CHAIN_FAILED`. Limited to 5 per minute.',
    access: [Role.COMPANY],
    limit: { name: 'contract-sign', max: 5, windowSec: 60 },
    params: contractParams,
    body: signContractBody,
    response: contractResponse,
  },
  async ({ user, params, body }) => signContract(user, params.id, params.contractId, body.wallet, body.signature as `0x${string}`),
);
