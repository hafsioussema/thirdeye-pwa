import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { getPassport } from '@/lib/logistics/assets';
import { codeParams, passportResponse } from '@/lib/logistics/schemas';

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
