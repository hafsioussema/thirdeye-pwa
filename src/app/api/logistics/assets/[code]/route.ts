import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { getPassport, updateAsset } from '@/lib/logistics/assets';
import { assetResponse, codeParams, passportResponse, updateAssetBody } from '@/lib/logistics/schemas';

export const GET = route(
  {
    summary: "A piece of equipment and its passport",
    description: "Where it is, its condition and its history, latest first. 404 for a code that is not the caller's.",
    access: [Role.COMPANY],
    params: codeParams,
    response: passportResponse,
  },
  async ({ user, params }) => getPassport(user, params.code),
);

export const PATCH = route(
  {
    summary: 'Edit a piece of equipment',
    description: 'Name, category, value or note. Where it is and its condition change through moves and condition reports, which keep their history. 404 for a retired piece.',
    access: [Role.COMPANY],
    params: codeParams,
    body: updateAssetBody,
    response: assetResponse,
  },
  async ({ user, params, body }) => updateAsset(user, params.code, body),
);
