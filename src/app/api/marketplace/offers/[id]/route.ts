import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { idParams, offerResponse, updateOfferBody } from '@/lib/spaces/schemas';
import { updateOffer } from '@/lib/spaces/service';
export const PATCH = route({ access: [Role.HYPERMARKET], summary: 'Update or archive an owned commercial offer', params: idParams, body: updateOfferBody, response: offerResponse }, async ({ user, params, body }) => updateOffer(user, params.id, body));
