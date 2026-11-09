import { Role } from '@/lib/auth/roles';
import { recordRentalTx } from '@/lib/campaigns/contracts';
import { contractChainTxBody, contractParams, contractResponse } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: 'Record the deposit or the withdrawal the hypermarket sent from its wallet',
    description:
      "The hypermarket pays its deposit (StandAgreement.payDeposit) or withdraws from the rental (StandAgreement.withdraw) from its own wallet, then sends the transaction hash here. The app waits for it, checks it is this contract's, and records what the chain now holds: the deposit, the brand's collection card, or the withdrawal (which takes the stand off the campaign; the deposit is refunded, or goes to the brand at the last minute). " +
      "Hypermarket only. 409 `CONTRACT_NOT_REGISTERED`; 400 for another contract's transaction; 502 `CHAIN_FAILED`. Limited to 5 per minute.",
    access: [Role.HYPERMARKET],
    limit: { name: 'contract-chain-tx', max: 5, windowSec: 60 },
    params: contractParams,
    body: contractChainTxBody,
    response: contractResponse,
  },
  async ({ user, params, body }) => recordRentalTx(user, params.id, params.contractId, body.action, body.tx as `0x${string}`),
);
