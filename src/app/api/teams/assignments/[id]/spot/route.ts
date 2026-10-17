import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { setSpotBody, setSpotResponse } from '@/lib/teams/schemas';
import { setSpot } from '@/lib/teams/service';
import { idParams } from '@/lib/users/schemas';

export const PATCH = route(
  {
    summary: 'Place a stand on the 3D store plan',
    description:
      "Sets where the assignment's stand is on the store plan (`spot.x` across the store as you walk in, `spot.y` from the shop front to the back, 0 to 1), or `null` to place it from its name again. Every current assignment of the caller on the same store, pin and place moves with it; they are returned. 409 if the assignment is over or has no store on the map, 404 for anything outside the caller's team.",
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    body: setSpotBody,
    response: setSpotResponse,
  },
  async ({ user, params, body }) => setSpot(user, params.id, body.spot),
);
