import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { swapBody, swapResponse, teamSwapsResponse } from '@/lib/teams/schemas';
import { askSwap, teamSwaps } from '@/lib/teams/swaps';

export const POST = route(
  {
    summary: 'Ask a colleague to take a day',
    description:
      "The calling Sales Promoter asks a colleague of the same project manager's team to take one day of their mission (today before the end of the shift, or later; not checked in, else 409 `DAY_OVER`). The colleague must be free that day (409 `NOT_FREE`); one open request per day (409 `ALREADY_ASKED`). The colleague is told; 404 for anyone else's mission.",
    access: [Role.SALES_PROMOTER],
    body: swapBody,
    response: swapResponse,
    status: 201,
  },
  async ({ user, body }) => Response.json(await askSwap(user, body), { status: 201 }),
);

export const GET = route(
  {
    summary: "My team's day swaps",
    description: "Day swaps in the caller's team: accepted by the colleague and waiting for the caller, then the last two weeks' decisions.",
    access: [Role.PROJECT_MANAGER],
    response: teamSwapsResponse,
  },
  async ({ user }) => teamSwaps(user),
);
