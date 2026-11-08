import { z } from 'zod';
import { CAREER_LEVELS } from '@/models/ProfessionalProfile';
import { OFFER_PAY_UNITS, OFFER_STATUSES } from '@/models/JobOffer';
import { idParams } from '@/lib/users/schemas';
import { offerDateIssues } from './dates';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'must be a 24-character hex id');
const point = z.strictObject({
  type: z.literal('Point'),
  coordinates: z.tuple([z.number().gte(-180).lte(180), z.number().gte(-90).lte(90)]),
});
const store = z
  .strictObject({
    name: z.string().trim().min(1).max(80),
    location: z.strictObject({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  })
  .describe("Offers for promoters only: the store they work in, as on the Team map (name and pin). The missions made when they are accepted take it. Not used for matching.");
const hour = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'must be a valid HH:mm time');
const schedule = z.strictObject({
  days: z.array(z.string().trim().min(1).max(20)).min(1).max(7),
  from: hour,
  to: hour,
});

const offerFields = {
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(5000),
  headcount: z.number().int().min(1).max(200),
  city: z.string().trim().min(1).max(100),
  location: point.optional(),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  schedule,
  payCents: z.number().int().min(0),
  payUnit: z.enum(OFFER_PAY_UNITS),
  requiredSkills: z.array(objectId).max(30).refine((ids) => new Set(ids).size === ids.length, 'requiredSkills must be unique'),
  minLevel: z.enum(CAREER_LEVELS).default(CAREER_LEVELS[0]),
  campaignId: objectId.nullable().optional(),
  store: store.nullable().optional(),
};

/** Date rules shared with the offer form (src/lib/offers/dates.ts); the message is the rule's code, which the form translates. */
function addDateIssues(context: z.RefinementCtx, start: Date, end: Date | undefined, checkStart: boolean) {
  const issues = offerDateIssues(start, end ?? start, { checkStart });
  for (const [field, issue] of Object.entries(issues)) context.addIssue({ code: 'custom', path: [field], message: issue });
}

export const createOfferBody = z.strictObject(offerFields).superRefine((value, context) => {
  addDateIssues(context, value.startDate, value.endDate, true);
  if (value.schedule.from >= value.schedule.to) context.addIssue({ code: 'custom', path: ['schedule', 'to'], message: 'schedule.to must be after schedule.from' });
});

export const patchOfferBody = z.strictObject({
  title: offerFields.title.optional(),
  description: offerFields.description.optional(),
  headcount: offerFields.headcount.optional(),
  city: offerFields.city.optional(),
  location: offerFields.location,
  startDate: offerFields.startDate.optional(),
  endDate: offerFields.endDate.optional(),
  schedule: offerFields.schedule.optional(),
  payCents: offerFields.payCents.optional(),
  payUnit: offerFields.payUnit.optional(),
  requiredSkills: offerFields.requiredSkills.optional(),
  minLevel: offerFields.minLevel.optional(),
  campaignId: offerFields.campaignId,
  store: offerFields.store,
}).superRefine((value, context) => {
  // A changed start date must be valid; the end is checked against it when both come together (else in the service).
  if (value.startDate) addDateIssues(context, value.startDate, value.endDate, true);
  if (value.schedule && value.schedule.from >= value.schedule.to) context.addIssue({ code: 'custom', path: ['schedule', 'to'], message: 'schedule.to must be after schedule.from' });
});

export const offerQuery = z.strictObject({
  status: z.enum(OFFER_STATUSES).optional(),
  cursor: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(100),
});

export const openOfferQuery = z.strictObject({
  city: z.string().trim().max(100).optional(),
  skill: objectId.optional(),
  minPayCents: z.coerce.number().int().min(0).optional(),
  near: z.string().regex(/^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/).optional(),
  maxKm: z.coerce.number().positive().max(1000).optional(),
  cursor: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(100),
});

const scheduleResponse = z.object({ days: z.array(z.string()), from: z.string(), to: z.string() });
const offerResponse = z.object({
  id: z.string(),
  ownerId: z.string(),
  targetRole: z.string(),
  title: z.string(),
  description: z.string(),
  headcount: z.number(),
  city: z.string(),
  location: point.nullable(),
  startDate: z.string(),
  endDate: z.string(),
  schedule: scheduleResponse,
  payCents: z.number(),
  payUnit: z.enum(OFFER_PAY_UNITS),
  requiredSkills: z.array(z.string()),
  minLevel: z.enum(CAREER_LEVELS),
  campaignId: z.string().nullable(),
  store: z.object({ name: z.string(), location: z.object({ lat: z.number(), lng: z.number() }) }).nullable(),
  status: z.enum(OFFER_STATUSES),
  filledCount: z.number(),
  publishedAt: z.string().nullable(),
  closedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const offerListResponse = z.object({ items: z.array(offerResponse), nextCursor: z.string().nullable() });
export { idParams };
export { offerResponse };
