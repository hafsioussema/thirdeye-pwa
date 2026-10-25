import { z } from 'zod';
import { layoutSchema } from '@/lib/layouts/schema';
import { offerResponse } from '@/lib/spaces/schemas';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/spaces/schemas';
import { readPublishedLayout } from '@/lib/layouts/service';
export const GET = route({ access: [Role.COMPANY, Role.HYPERMARKET, Role.ADMIN], summary: 'Explore published digital twin and linked rental offers', params: idParams, response: z.object({ storeId: z.string(), name: z.string(), layout: layoutSchema, spaces: z.array(z.object({ id: z.string(), name: z.string(), surfaceArea: z.number(), agentCapacity: z.number(), allowedActivities: z.array(z.string()), equipmentProvided: z.array(z.string()), status: z.string() })), offers: z.array(offerResponse) }) }, ({ params }) => readPublishedLayout(params.id));
