import { Role } from '@/lib/auth/roles';
import { releaseRentalDeposit } from '@/lib/campaigns/contracts';
import { contractParams, contractResponse } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const POST = route(
  {
    summary: "Give the hypermarket's deposit back once the rental is over",
    description:
      'Relays StandAgreement.releaseDeposit (the app pays the gas): the deposit can only go back to the hypermarket. ' +
      '409 `RENTAL_NOT_OVER` before the end of the last day, `NO_DEPOSIT_HELD` when there is nothing to give back, `CONTRACT_NOT_REGISTERED`; 502 `CHAIN_FAILED`. Limited to 5 per minute.',
    access: [Role.COMPANY, Role.HYPERMARKET], // the two parties
    limit: { name: 'contract-release', max: 5, windowSec: 60 },
    params: contractParams,
    response: contractResponse,
  },
  async ({ user, params }) => releaseRentalDeposit(user, params.id, params.contractId),
);
