import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { scanSettingsBody, storeResponse } from '@/lib/stores/schemas';
import { updateScanSettings } from '@/lib/stores/service';
import { idParams } from '@/lib/users/schemas';

export const PATCH = route(
  {
    summary: "Align a store's 3D scan and place stands in it",
    description: 'The scan\'s up axis, turn, scale and offset (so the floor is at 0 and the entrance in front), and/or where each stand is inside it, by stand key. 409 if the store has no scan.',
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    body: scanSettingsBody,
    response: storeResponse,
  },
  async ({ user, params, body }) => updateScanSettings(user, params.id, body),
);
