import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { updatePlace } from '@/lib/logistics/assets';
import { placeResponse, updatePlaceBody } from '@/lib/logistics/schemas';
import { idParams } from '@/lib/users/schemas';

export const PATCH = route(
  {
    summary: 'Rename or archive a place',
    description: "Archiving a place that still holds equipment is refused (409 `PLACE_NOT_EMPTY`). 404 for anything that is not the caller's.",
    access: [Role.COMPANY],
    params: idParams,
    body: updatePlaceBody,
    response: placeResponse,
  },
  async ({ user, params, body }) => updatePlace(user, params.id, body),
);
