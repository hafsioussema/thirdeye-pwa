import { z } from 'zod';
import { dinars } from '../campaigns/schemas';
import { isRealDay } from '../teams/days';
import { ACCESS_PERMISSIONS, INCENTIVE_STATUSES, LIMITS, SESSION_STATUSES, SURVEY_LOCALES, SURVEY_STATUSES, VARIANT_KEYS } from './constants';
import { questionSchema } from './survey-schema';

export { idParams } from '../users/schemas';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'must be a 24-character hex id');
const day = z.string().refine(isRealDay, 'must be a real day as YYYY-MM-DD');
const instant = z.iso.datetime({ offset: true }).transform((s) => new Date(s));
const title = z.string().trim().min(2).max(LIMITS.title);
const longText = z.string().trim().max(LIMITS.description);

// ---- surveys ----
export const surveyBody = z.strictObject({
  title,
  description: longText.default(''),
  locale: z.enum(SURVEY_LOCALES).default('fr'),
  campaignId: objectId.nullable().default(null),
  questions: z.array(questionSchema).max(LIMITS.questions).default([]),
});
export const surveyPatch = z.strictObject({
  title: title.optional(),
  description: longText.optional(),
  locale: z.enum(SURVEY_LOCALES).optional(),
  campaignId: objectId.nullable().optional(),
  questions: z.array(questionSchema).max(LIMITS.questions).optional(),
});
export const listSurveysQuery = z.strictObject({ status: z.enum(SURVEY_STATUSES).optional(), campaignId: objectId.optional() });

// ---- incentives ----
const incentiveFields = {
  campaignId: objectId,
  title,
  description: longText.default(''),
  redemptionInstructions: longText.default(''),
  productLabel: z.string().trim().max(120).default(''),
  discount: dinars,
  validFrom: day,
  validTo: day,
  maxQuantity: z.number().int().min(1).max(LIMITS.offerMaxQuantity),
  eligibility: z.strictObject({ couponValidDays: z.number().int().min(1).max(365).nullable().default(null) }).default({ couponValidDays: null }),
};
export const incentiveBody = z.strictObject(incentiveFields).refine((b) => b.validTo >= b.validFrom, { path: ['validTo'], message: 'must be on or after validFrom' });
export const incentivePatch = z.strictObject({
  title: title.optional(),
  description: longText.optional(),
  redemptionInstructions: longText.optional(),
  productLabel: z.string().trim().max(120).optional(),
  discount: dinars.optional(),
  validFrom: day.optional(),
  validTo: day.optional(),
  maxQuantity: z.number().int().min(1).max(LIMITS.offerMaxQuantity).optional(),
  eligibility: z.strictObject({ couponValidDays: z.number().int().min(1).max(365).nullable() }).optional(),
});
export const INCENTIVE_ACTIONS = ['activate', 'suspend', 'archive'] as const;
export const incentiveActionBody = z.strictObject({ action: z.enum(INCENTIVE_ACTIONS) });
export const listIncentivesQuery = z.strictObject({ status: z.enum(INCENTIVE_STATUSES).optional(), campaignId: objectId.optional() });

// ---- A/B experiment (variant B of a session; variant A is the session's own survey and offer) ----
export const experimentInput = z.strictObject({
  name: z.string().trim().min(2).max(80),
  labelA: z.string().trim().min(1).max(40).default('A'),
  labelB: z.string().trim().min(1).max(40).default('B'),
  surveyId: objectId,
  incentiveId: objectId.nullable().default(null),
});

// ---- sessions ----
export const sessionBody = z
  .strictObject({
    name: z.string().trim().min(2).max(100),
    campaignId: objectId,
    campaignSpaceId: objectId,
    surveyId: objectId,
    incentiveId: objectId.nullable().default(null),
    /** The promoter is identified by the e-mail of an existing, hired promoter account; no user directory is exposed. */
    promoterEmail: z.email().max(200),
    startsAt: instant,
    endsAt: instant,
    target: z.number().int().min(1).max(LIMITS.sessionTarget),
    experiment: experimentInput.nullable().default(null),
  })
  .refine((b) => b.endsAt > b.startsAt, { path: ['endsAt'], message: 'must be after startsAt' });
export const sessionPatch = z.strictObject({
  name: z.string().trim().min(2).max(100).optional(),
  surveyId: objectId.optional(),
  incentiveId: objectId.nullable().optional(),
  startsAt: instant.optional(),
  endsAt: instant.optional(),
  target: z.number().int().min(1).max(LIMITS.sessionTarget).optional(),
  experiment: experimentInput.nullable().optional(),
});
export const SESSION_ACTIONS = ['schedule', 'unschedule', 'open', 'pause', 'resume', 'close', 'archive'] as const;
export const sessionActionBody = z.strictObject({ action: z.enum(SESSION_ACTIONS) });
export const duplicateSessionBody = z.strictObject({ startsAt: instant.optional(), endsAt: instant.optional() });
export const listSessionsQuery = z.strictObject({ status: z.enum(SESSION_STATUSES).optional(), campaignId: objectId.optional() });

// ---- access grants ----
export const grantBody = z.strictObject({
  email: z.email().max(200),
  permissions: z.array(z.enum(ACCESS_PERMISSIONS)).min(1).max(2).refine((a) => new Set(a).size === a.length, 'must be unique'),
});
export const grantParams = z.strictObject({ id: objectId, grantId: objectId });

// ---- public participation ----
export const tokenParams = z.strictObject({ token: z.string().min(10).max(80) });
/** Random per browser and stable across visits: the A/B assignment key. Not an identifier of a person. */
export const participationQuery = z.strictObject({ k: z.uuid().optional() });
export const codeParams = z.strictObject({ code: z.string().min(8).max(80) });
export const submitBody = z.strictObject({
  /** Random per page load (UUID): sending the same one again returns the first result instead of a second response. */
  submissionKey: z.uuid(),
  /** Needed only when the session runs an A/B experiment. */
  assignmentKey: z.uuid().optional(),
  answers: z.record(z.string().max(40), z.union([z.number(), z.string().max(LIMITS.textMax * 2), z.array(z.string().max(40)).max(LIMITS.options)])).refine((a) => Object.keys(a).length <= LIMITS.questions, 'too many answers'),
});

// ---- assisted (offline) capture ----
const rawAnswers = z.record(z.string().max(40), z.union([z.number(), z.string().max(LIMITS.textMax * 2), z.array(z.string().max(40)).max(LIMITS.options)])).refine((a) => Object.keys(a).length <= LIMITS.questions, 'too many answers');
export const assistedEntry = z.strictObject({
  /** Created on the device when the entry is typed: the idempotency key of its upload. */
  entryId: z.uuid(),
  /** The survey VERSION that was on screen. */
  surveyId: objectId,
  variantKey: z.enum(VARIANT_KEYS).nullable().default(null),
  capturedAt: instant,
  answers: rawAnswers,
});
export const assistedBody = z.strictObject({ entries: z.array(assistedEntry).min(1).max(LIMITS.assistedBatch) });

// ---- redemption ----
export const previewBody = z.strictObject({ code: z.string().trim().min(8).max(200) });
export const redeemBody = z.strictObject({ code: z.string().trim().min(8).max(200), idempotencyKey: z.uuid() });

// ---- analytics ----
export const analyticsQuery = z.strictObject({
  campaignId: objectId.optional(),
  sessionIds: z.string().regex(/^[a-f\d]{24}(,[a-f\d]{24}){0,19}$/i).optional(),
  from: day.optional(),
  to: day.optional(),
});
export const exportQuery = analyticsQuery.extend({ format: z.enum(['csv', 'pdf']), kind: z.enum(['summary', 'responses']).default('summary') });
export const responsesQuery = z.strictObject({ limit: z.coerce.number().int().min(1).max(100).default(50), before: objectId.optional() });

// ---- AI ----
export const aiRunBody = z.strictObject({
  question: z.string().trim().min(8).max(500),
  campaignId: objectId.optional(),
  sessionIds: z.array(objectId).max(20).optional(),
  from: day.optional(),
  to: day.optional(),
  /** Run again even if an identical analysis on unchanged data exists. */
  fresh: z.boolean().default(false),
});
