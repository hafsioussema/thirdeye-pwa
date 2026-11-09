import type { Types } from 'mongoose';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { EngagementCoupon } from '@/models/EngagementCoupon';
import { EngagementIncentive } from '@/models/EngagementIncentive';
import { EngagementResponse } from '@/models/EngagementResponse';
import type { EngagementSessionDoc } from '@/models/EngagementSession';
import { EngagementSurvey } from '@/models/EngagementSurvey';
import type { VariantKey } from './constants';
import { companyScope, NOT_FOUND, oid, sessionFor, validId } from './scope';
import { variantIndex } from './tokens';

/**
 * A/B experiments: ONE session, TWO variants. A is the session's own survey and offer, B is an explicit alternative
 * (a different survey version and/or a different offer). A visitor is assigned by `variantIndex(session, key)`: stable for
 * the same key, about half each. What is compared is only what both variants share, the satisfaction question and the
 * coupon outcome, and every rate is shown with its counts. No significance test is computed, and the UI says so.
 */
export interface ExperimentInput {
  name: string;
  labelA: string;
  labelB: string;
  surveyId: string;
  incentiveId: string | null;
}

export interface Variant {
  key: VariantKey;
  label: string;
  surveyId: Types.ObjectId;
  surveyVersion: number;
  incentiveId: Types.ObjectId | null;
}

/** The two variants of a session, or null when it has no experiment. */
export function variantsOf(s: Pick<EngagementSessionDoc, 'surveyId' | 'surveyVersion' | 'incentiveId' | 'experiment'>): [Variant, Variant] | null {
  const e = s.experiment;
  if (!e) return null;
  return [
    { key: 'A', label: e.labelA, surveyId: s.surveyId, surveyVersion: s.surveyVersion, incentiveId: s.incentiveId ?? null },
    { key: 'B', label: e.labelB, surveyId: e.surveyId, surveyVersion: e.surveyVersion, incentiveId: e.incentiveId ?? null },
  ];
}

/** What a visitor with this assignment key gets. Without an experiment: the session's own survey and offer. */
export function assign(s: Pick<EngagementSessionDoc, '_id' | 'surveyId' | 'surveyVersion' | 'incentiveId' | 'experiment'>, assignmentKey: string | undefined): Variant | null {
  const v = variantsOf(s);
  if (!v) return null;
  return v[variantIndex(String(s._id), assignmentKey ?? '')];
}

/** The offer a submission must use: its variant's, or the session's. */
export const incentiveFor = (s: Pick<EngagementSessionDoc, 'surveyId' | 'surveyVersion' | 'incentiveId' | 'experiment'>, variantKey: VariantKey | null | undefined): Types.ObjectId | null => {
  const v = variantsOf(s);
  return v && variantKey ? v.find((x) => x.key === variantKey)!.incentiveId : (s.incentiveId ?? null);
};

/** Validates and builds the stored experiment (variant B) for a session being created or edited. */
export async function buildExperiment(user: Principal, ctx: { campaignId: string; surveyId: string; incentiveId: string | null }, input: ExperimentInput): Promise<NonNullable<EngagementSessionDoc['experiment']>> {
  if (!validId(input.surveyId)) throw NOT_FOUND();
  const [a, b] = await Promise.all([
    EngagementSurvey.findOne({ $and: [{ _id: ctx.surveyId }, companyScope(user)] }).lean(),
    EngagementSurvey.findOne({ $and: [{ _id: input.surveyId }, companyScope(user)] }).lean(),
  ]);
  if (!a || !b) throw NOT_FOUND();
  if (b.status !== 'published') throw new HttpError(409, 'The variant B survey version must be published', 'SURVEY_NOT_PUBLISHED');
  if (b.campaignId && String(b.campaignId) !== ctx.campaignId) throw new HttpError(409, 'This survey belongs to another campaign', 'SURVEY_CAMPAIGN_MISMATCH');
  if (input.incentiveId) {
    if (!validId(input.incentiveId)) throw NOT_FOUND();
    const o = await EngagementIncentive.findOne({ $and: [{ _id: input.incentiveId }, companyScope(user)] }).lean();
    if (!o) throw NOT_FOUND();
    if (String(o.campaignId) !== ctx.campaignId) throw new HttpError(409, 'This offer belongs to another campaign', 'INCENTIVE_CAMPAIGN_MISMATCH');
    if (o.status === 'archived') throw new HttpError(409, 'This offer is archived', 'INCENTIVE_ARCHIVED');
  }
  if (String(a._id) === String(b._id) && (input.incentiveId ?? null) === (ctx.incentiveId ?? null)) {
    throw new HttpError(409, 'Variant B must differ from A (another survey version or another offer)', 'EXPERIMENT_NO_DIFFERENCE');
  }
  // Outcomes are only comparable through a question both surveys share: the satisfaction rating.
  const score = (qs: typeof a.questions) => qs.find((q) => q.metric === 'overall_rating' && q.type === 'rating');
  if (!score(a.questions) || !score(b.questions)) {
    throw new HttpError(409, 'Both surveys need the satisfaction rating question to be comparable', 'EXPERIMENT_NOT_COMPARABLE');
  }
  return { name: input.name, labelA: input.labelA, labelB: input.labelB, surveyId: b._id, surveySeriesId: b.seriesId, surveyVersion: b.version, incentiveId: input.incentiveId ? oid(input.incentiveId) : null };
}

export interface VariantResult {
  key: VariantKey;
  label: string;
  surveyVersion: number;
  responses: number;
  couponsIssued: number;
  couponsRedeemed: number;
  /** Cohort rate: redeemed / issued, or null when none was issued. */
  redemptionRate: number | null;
  avgRating: number | null;
  ratingCount: number;
}

export interface ExperimentResults {
  name: string;
  variants: [VariantResult, VariantResult];
  /** B minus A, in percentage points / rating points, only when both sides have data. Never a significance claim. */
  difference: { redemptionPoints: number | null; ratingPoints: number | null };
  /** Variants with fewer than this many responses are too small to read much into. */
  minSample: number;
  smallSample: boolean;
}

export const MIN_SAMPLE = 30;
const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

export async function experimentResults(user: Principal, sessionId: string): Promise<ExperimentResults> {
  const { session } = await sessionFor(user, sessionId, 'owner');
  const v = variantsOf(session);
  if (!v) throw new HttpError(404, 'This session has no experiment', 'NO_EXPERIMENT');
  const base = { companyId: session.companyId, sessionId: session._id };
  const [resp, coupons] = await Promise.all([
    EngagementResponse.aggregate<{ _id: string | null; n: number; rated: number; sum: number }>([
      { $match: { ...base, variantKey: { $in: ['A', 'B'] } } },
      { $group: { _id: '$variantKey', n: { $sum: 1 }, rated: { $sum: { $cond: [{ $ne: ['$rating', null] }, 1, 0] } }, sum: { $sum: { $ifNull: ['$rating', 0] } } } },
    ]),
    EngagementCoupon.aggregate<{ _id: string | null; issued: number; redeemed: number }>([
      { $match: { ...base, variantKey: { $in: ['A', 'B'] } } },
      { $group: { _id: '$variantKey', issued: { $sum: 1 }, redeemed: { $sum: { $cond: [{ $eq: ['$status', 'redeemed'] }, 1, 0] } } } },
    ]),
  ]);
  const result = (variant: Variant): VariantResult => {
    const r = resp.find((x) => x._id === variant.key);
    const c = coupons.find((x) => x._id === variant.key);
    return {
      key: variant.key,
      label: variant.label,
      surveyVersion: variant.surveyVersion,
      responses: r?.n ?? 0,
      couponsIssued: c?.issued ?? 0,
      couponsRedeemed: c?.redeemed ?? 0,
      redemptionRate: c && c.issued > 0 ? round(c.redeemed / c.issued, 4) : null,
      avgRating: r && r.rated > 0 ? round(r.sum / r.rated, 2) : null,
      ratingCount: r?.rated ?? 0,
    };
  };
  const [a, b] = [result(v[0]), result(v[1])];
  return {
    name: session.experiment!.name,
    variants: [a, b],
    difference: {
      redemptionPoints: a.redemptionRate !== null && b.redemptionRate !== null ? round((b.redemptionRate - a.redemptionRate) * 100, 1) : null,
      ratingPoints: a.avgRating !== null && b.avgRating !== null ? round(b.avgRating - a.avgRating, 2) : null,
    },
    minSample: MIN_SAMPLE,
    smallSample: a.responses < MIN_SAMPLE || b.responses < MIN_SAMPLE,
  };
}
