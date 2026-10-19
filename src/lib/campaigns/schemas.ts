import { z } from 'zod';
import { isRealDay } from '../teams/days';
import { CAMPAIGN_STATUSES, CAMPAIGN_TYPES } from './types';

/** A calendar day, "YYYY-MM-DD". */
const day = z.string().refine(isRealDay, 'must be a real day as YYYY-MM-DD');

/** An amount in Tunisian dinars, up to 3 decimals (millimes). */
export const dinars = z
  .number()
  .positive()
  .max(1_000_000_000)
  .refine((v) => Math.abs(Math.round(v * 1000) - v * 1000) < 1e-6, 'must have at most 3 decimals (millimes)');

const name = z.string().trim().min(2).max(80);
const client = z.string().trim().min(1).max(80);
const objective = z.string().trim().min(1).max(500);
const type = z.enum(CAMPAIGN_TYPES);

/** The brand never sends its own id: the owner is always the caller. New campaigns are drafts. */
export const createCampaignBody = z
  .strictObject({
    name,
    client: client.describe('Who the campaign is run for'),
    objective: objective.optional(),
    type,
    budget: dinars.describe('Planned budget in TND'),
    startsAt: day,
    endsAt: day.describe('Last day, inclusive'),
  })
  .refine((b) => b.endsAt >= b.startsAt, { path: ['endsAt'], message: 'must be on or after startsAt' });

/** Any subset of the fields; `objective: null` clears it. Dates are checked against the stored ones in the service. */
export const updateCampaignBody = z
  .strictObject({
    name: name.optional(),
    client: client.optional(),
    objective: objective.nullable().optional(),
    type: type.optional(),
    budget: dinars.optional(),
    startsAt: day.optional(),
    endsAt: day.optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'nothing to update' })
  .refine((b) => !b.startsAt || !b.endsAt || b.endsAt >= b.startsAt, { path: ['endsAt'], message: 'must be on or after startsAt' });

export const listCampaignsQuery = z.strictObject({
  status: z.enum(CAMPAIGN_STATUSES).optional(),
  type: type.optional(),
  q: z.string().trim().min(1).max(80).optional().describe('Searches the name and the client'),
});

// Response shape (documentation only). Keep in sync with toCampaign in service.ts.
export const campaignResponse = z.object({
  id: z.string(),
  name: z.string(),
  client: z.string(),
  objective: z.string().nullable(),
  type,
  budget: z.number().describe('Planned budget in TND'),
  startsAt: z.string(),
  endsAt: z.string(),
  status: z.enum(CAMPAIGN_STATUSES),
  launchedAt: z.string().nullable(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const campaignListResponse = z.array(campaignResponse);

// Shared with client components (this file has no server-only imports).
export type CampaignView = z.infer<typeof campaignResponse>;
export type CreateCampaignBody = z.infer<typeof createCampaignBody>;
export type UpdateCampaignBody = z.infer<typeof updateCampaignBody>;
export type ListCampaignsQuery = z.infer<typeof listCampaignsQuery>;
