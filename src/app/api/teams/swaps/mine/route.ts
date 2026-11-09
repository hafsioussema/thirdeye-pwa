import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { mySwapsResponse } from '@/lib/teams/schemas';
import { mySwaps } from '@/lib/teams/swaps';

export const GET = route(
  {
    summary: 'My day swaps',
    description: 'The day swaps the calling Sales Promoter asked and the ones asked to them, from two weeks ago on.',
    access: [Role.SALES_PROMOTER],
    response: mySwapsResponse,
  },
  async ({ user }) => mySwaps(user),
);
