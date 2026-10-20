import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { listInspections, saveInspection } from '@/lib/teams/inspections';
import { inspectionResponse, saveInspectionBody } from '@/lib/teams/schemas';

export const GET = route(
  {
    summary: "The caller's store inspections",
    description: 'Inspections of the last 60 days by the calling Project Manager (the round in the 3D store), latest first. Only their own; promoters by name only.',
    access: [Role.PROJECT_MANAGER],
    response: z.array(inspectionResponse),
  },
  async ({ user }) => listInspections(user),
);

export const POST = route(
  {
    summary: "Save today's inspection of a store",
    description:
      "The checks of each stand (stand set up, stock, signage, promoter: `ok`, `issue` or null) and an optional note. One inspection per store and day: saving again updates it. The store must be one of the caller's (404 otherwise); who worked on each stand comes from the caller's assignments, not from the request.",
    access: [Role.PROJECT_MANAGER],
    body: saveInspectionBody,
    response: inspectionResponse,
  },
  async ({ user, body }) => saveInspection(user, body),
);
