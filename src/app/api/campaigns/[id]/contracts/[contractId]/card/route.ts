import { Role } from '@/lib/auth/roles';
import { rentalCard } from '@/lib/campaigns/contracts';
import { contractCardResponse, contractParams } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: "The brand's collection card (NFT) of a rental",
    description:
      'Reads the RentalCard NFT minted to the brand once the rental is complete (both signatures and the deposit): its name and its SVG picture, drawn on chain from the rental\'s live state (active, ended, cancelled). Read-only, no gas. ' +
      '404 while it is not minted; 409 `CONTRACT_NOT_REGISTERED`. Limited to 30 per minute.',
    access: [Role.COMPANY, Role.HYPERMARKET], // the two parties
    limit: { name: 'contract-card', max: 30, windowSec: 60 },
    params: contractParams,
    response: contractCardResponse,
  },
  async ({ user, params }) => rentalCard(user, params.id, params.contractId),
);
