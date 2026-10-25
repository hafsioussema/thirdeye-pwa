import { z } from 'zod';
import { isRealDay } from './days';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'must be a 24-character hex id');

/** A calendar day, "YYYY-MM-DD". */
export const day = z.string().refine(isRealDay, 'must be a real day as YYYY-MM-DD');

/** A pin on the real map (WGS 84). */
export const location = z.strictObject({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

/** A building outline: a closed or open ring of [lng, lat] points (the first point may be repeated at the end). */
export const footprint = z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(3).max(200);

/** About 1 km: an outline belongs to the pinned store, not to a building across town. */
const NEAR = 0.01;

/** The PM never sends their own id: the team owner is always the caller. */
export const createAssignmentBody = z
  .strictObject({
    promoterId: objectId,
    startsAt: day,
    endsAt: day.describe('Last working day, inclusive'),
    storeName: z.string().trim().min(1).max(80).optional(),
    location: location.optional().describe('The stand on the Team map; needs storeName'),
    footprint: footprint.optional().describe("The store building's outline, drawn in 3D on the Team map; needs location"),
    place: z.string().trim().min(1).max(120).optional().describe('Where in the store, e.g. aisle 7'),
  })
  .refine((b) => b.endsAt >= b.startsAt, { path: ['endsAt'], message: 'must be on or after startsAt' })
  .refine((b) => !b.location || b.storeName, { path: ['storeName'], message: 'is required with a location' })
  .refine((b) => !b.footprint || b.location, { path: ['location'], message: 'is required with a footprint' })
  .refine(
    (b) => !b.footprint || !b.location || b.footprint.every(([lng, lat]) => Math.abs(lng - b.location!.lng) < NEAR && Math.abs(lat - b.location!.lat) < NEAR),
    { path: ['footprint'], message: 'must be around the location' },
  );

/**
 * Changes an assignment of the caller's team: its days (the first day only before it starts) and its stand in the
 * same store. The promoter, store and owner never change here (replace the promoter instead).
 */
export const updateAssignmentBody = z
  .strictObject({
    startsAt: day.optional().describe('Only while the assignment has not started'),
    endsAt: day.optional().describe('Last working day, inclusive; today or later'),
    place: z.string().trim().min(1).max(120).nullable().optional().describe('The stand in the store (null: no place given)'),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'nothing to change' })
  .refine((b) => !b.startsAt || !b.endsAt || b.endsAt >= b.startsAt, { path: ['endsAt'], message: 'must be on or after startsAt' });

/** A spot on the 3D store plan: x across the store as you walk in, y from the shop front to the back, 0 to 1. */
export const floorSpot = z.strictObject({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });

/** Places a stand on the store plan, or (null) goes back to placing it from its name. */
export const setSpotBody = z.strictObject({
  spot: floorSpot.nullable().describe('null: the plan places the stand from its name again'),
});

/** One item of a stand check: fine, a problem, or not checked. */
export const checkValue = z.enum(['ok', 'issue']).nullable();
/** What the PM checks at each stand: set up, products in stock, signage (POS material) in place, promoter there and in uniform. */
export const CHECK_ITEMS = ['stand', 'stock', 'signage', 'promoter'] as const;

/** A store visit: the checks of its stands, today. The PM and the promoters on each stand come from the server. */
export const saveInspectionBody = z.strictObject({
  storeName: z.string().trim().min(1).max(80),
  location,
  stands: z
    .array(
      z.strictObject({
        place: z.string().trim().min(1).max(120).nullable().describe('The stand as the assignments name it; null when no place is given'),
        checks: z.strictObject({ stand: checkValue, stock: checkValue, signage: checkValue, promoter: checkValue }),
        note: z.string().trim().max(280).optional(),
      }),
    )
    .min(1)
    .max(30),
});

/** Hands the rest of an assignment to another promoter, from `from` (today if left out) to its last day. */
export const replaceAssignmentBody = z.strictObject({
  promoterId: objectId,
  from: day.optional().describe('First day of the replacement; today if left out'),
});

/** Both or neither: with a period, promoters busy during it are left out. */
export const availablePromotersQuery = z
  .strictObject({ from: day.optional(), to: day.optional() })
  .refine((q) => !q.from === !q.to, { message: 'from and to go together' })
  .refine((q) => !q.from || !q.to || q.to >= q.from, { path: ['to'], message: 'must be on or after from' });

// Response shapes (documentation only). Keep in sync with toMember / toAvailable in service.ts.
export const assignmentStatus = z.enum(['planned', 'active', 'finished', 'ended', 'cancelled']);


export const teamMemberResponse = z.object({
  id: z.string().describe('Assignment id'),
  status: assignmentStatus,
  startsAt: z.string(),
  endsAt: z.string(),
  storeName: z.string().nullable(),
  location: z.object({ lat: z.number(), lng: z.number() }).nullable(),
  footprint: z.array(z.tuple([z.number(), z.number()])).nullable().describe('Building outline, [lng, lat] points'),
  place: z.string().nullable(),
  floorSpot: z.object({ x: z.number(), y: z.number() }).nullable().describe('Where the stand is on the 3D store plan, 0 to 1'),
  promoter: z.object({
    id: z.string(),
    name: z.string(),
    skills: z.array(z.string()),
    isActive: z.boolean().describe('false once HR deactivated the account'),
    phone: z.string().nullable().describe('Only while the assignment is planned or active'),
  }),
  evaluation: z.object({ rating: z.number(), attended: z.boolean() }).nullable().describe('Set once the PM evaluated this finished assignment'),
});

export const replaceResponse = z.object({
  replaced: teamMemberResponse.describe('The original assignment, now ending the day before (or cancelled)'),
  replacement: teamMemberResponse.describe('The new assignment, same store and place, until the original last day'),
});

export const setSpotResponse = z.array(teamMemberResponse).describe('Every current assignment on that stand, now at the new spot');

export const inspectionResponse = z.object({
  id: z.string(),
  day: z.string(),
  visitedAt: z.string(),
  storeName: z.string(),
  location: z.object({ lat: z.number(), lng: z.number() }),
  stands: z.array(
    z.object({
      place: z.string().nullable(),
      checks: z.object({ stand: checkValue, stock: checkValue, signage: checkValue, promoter: checkValue }),
      note: z.string().nullable(),
      promoters: z.array(z.object({ id: z.string(), name: z.string() })),
    }),
  ),
  issues: z.number().describe('Checks marked "issue", all stands together'),
});

export const availablePromoterResponse = z.object({ id: z.string(), name: z.string(), skills: z.array(z.string()) });

// Shared with client components (this file has no server-only imports).
export type TeamMember = z.infer<typeof teamMemberResponse>;
export type FloorSpot = z.infer<typeof floorSpot>;
export type Inspection = z.infer<typeof inspectionResponse>;
export type StandChecks = Inspection['stands'][number]['checks'];
export type AvailablePromoter = z.infer<typeof availablePromoterResponse>;
