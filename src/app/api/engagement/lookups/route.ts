import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { acceptedStands, campaignOptions } from '@/lib/engagement/adapters';
import { route } from '@/lib/http/route';

const query = z.strictObject({ campaignId: z.string().regex(/^[a-f\d]{24}$/i).optional() });

export const GET = route(
  {
    summary: 'Selectors for the engagement forms',
    description: "The brand's campaigns, or with `campaignId` the accepted stand bookings of that campaign (the only places a session can run).",
    access: [Role.COMPANY],
    query,
  },
  async ({ user, query }) => (query.campaignId ? { stands: await acceptedStands(user, query.campaignId) } : { campaigns: await campaignOptions(user) }),
);
