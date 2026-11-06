import { Role } from '@/lib/auth/roles';
import { createPreset, listPresets } from '@/lib/campaigns/presets';
import { presetBody, presetListResponse, presetResponse } from '@/lib/campaigns/schemas';
import { created, route } from '@/lib/http/route';

export const GET = route(
  {
    summary: "The brand's own objectives and missions",
    description: 'Offered in the campaign form next to the standard ones. Missions carry their closest standard type.',
    access: [Role.COMPANY],
    response: presetListResponse,
  },
  async ({ user }) => listPresets(user),
);

export const POST = route(
  {
    summary: 'Add an objective or a mission to the brand\'s list',
    description:
      'A mission names its closest standard type (`baseType`): stands, bookings and contracts use it. The same wording (case ignored) ' +
      'returns the entry already there. 409 `PRESET_LIMIT` past 30 of a kind.',
    access: [Role.COMPANY],
    body: presetBody,
    response: presetResponse,
    status: 201,
  },
  async ({ user, body }) => created((await createPreset(user, body)).preset),
);
