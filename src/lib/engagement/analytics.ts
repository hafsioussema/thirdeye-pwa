import type { Types } from 'mongoose';
import type { Principal } from '../auth/principal';
import { dayString, toDay } from '../teams/days';
import { EngagementCoupon } from '@/models/EngagementCoupon';
import { EngagementResponse } from '@/models/EngagementResponse';
import { EngagementSession, type EngagementSessionDoc } from '@/models/EngagementSession';
import { EngagementSurvey } from '@/models/EngagementSurvey';
import { type AnomalyFlag, redemptionFlags, responseFlags } from './anomalies';
import { RATING_MAX } from './constants';
import { companyScope, oid } from './scope';
import { type Question, questionSignature } from './survey-schema';

/**
 * Metrics are computed on the server from stored rows and always come with their counts. Definitions (also shown in the
 * UI and the exports, see DEFINITIONS):
 *
 * - Completed surveys: responses submitted (`submittedAt` in the period).
 * - Coupons issued: coupons whose `issuedAt` is in the period.
 * - Redemption rate (cohort): of the coupons issued in the period, the share redeemed so far. `null` ("not available")
 *   when none were issued; never 0% by default.
 * - Redemptions in the period: coupons whose `redeemedAt` is in the period (may belong to coupons issued earlier).
 * - Average rating: mean of the satisfaction question (1-5) over responses that answered it, with that count.
 * - Without a period every figure is a current total.
 *
 * Not inferred, ever: foot traffic from submissions, samples handed out from scans, purchases from stated intent,
 * sales or ROI from redemptions, or promoter performance from customer outcomes.
 */
export const DEFINITIONS = ['completed', 'issued', 'redemptionRate', 'redemptionsInPeriod', 'avgRating', 'currentTotals', 'notInferred'] as const;

export interface AnalyticsFilter {
  campaignId?: string;
  sessionIds?: string[];
  from?: string;
  to?: string;
}

export interface SessionMetrics {
  id: string;
  name: string;
  storeName: string;
  city: string;
  status: string;
  campaignId: string;
  startsAt: string;
  endsAt: string;
  target: number;
  surveyVersion: number;
  responses: number;
  /** responses / target, not capped (can exceed 1). */
  progress: number;
  couponsIssued: number;
  couponsRedeemed: number;
  /** Cohort rate, or null when no coupon was issued in the period. */
  redemptionRate: number | null;
  avgRating: number | null;
  ratingCount: number;
  redemptionsInPeriod: number;
  isDemo: boolean;
}

export interface Distribution {
  questionId: string;
  prompt: string;
  type: string;
  /** Survey versions whose identical question definition is merged here. */
  versions: number[];
  answered: number;
  options: { id: string; label: string; count: number; share: number | null }[];
}

export interface Analytics {
  filter: AnalyticsFilter;
  generatedAt: string;
  totals: {
    sessions: number;
    responses: number;
    couponsIssued: number;
    couponsRedeemed: number;
    redemptionRate: number | null;
    redemptionsInPeriod: number;
    avgRating: number | null;
    ratingCount: number;
  };
  sessions: SessionMetrics[];
  trend: { day: string; responses: number; couponsIssued: number; redemptions: number }[];
  distributions: Distribution[];
  /** 'comparable' when every selected session used a satisfaction question of the same definition. */
  ratingComparability: 'comparable' | 'partial' | 'none';
  anomalies: AnomalyFlag[];
  truncated: boolean;
  demo: boolean;
}

const MAX_RESPONSES = 20_000;
const round = (n: number, d = 4) => Math.round(n * 10 ** d) / 10 ** d;
const rate = (num: number, den: number) => (den > 0 ? round(num / den) : null);

function periodOf(f: AnalyticsFilter) {
  const from = f.from ? toDay(f.from) : null;
  const to = f.to ? new Date(toDay(f.to).getTime() + 86_400_000) : null; // inclusive last day
  return { from, to };
}
const between = (field: string, p: { from: Date | null; to: Date | null }) => (p.from || p.to ? { [field]: { ...(p.from && { $gte: p.from }), ...(p.to && { $lt: p.to }) } } : {});

export async function sessionsInScope(user: Principal, f: AnalyticsFilter): Promise<EngagementSessionDoc[]> {
  const filters: Record<string, unknown>[] = [companyScope(user)];
  if (f.campaignId) filters.push({ campaignId: oid(f.campaignId) });
  if (f.sessionIds?.length) filters.push({ _id: { $in: f.sessionIds.map(oid) } });
  return EngagementSession.find({ $and: filters }).sort({ startsAt: -1 }).limit(200).lean();
}

export async function computeAnalytics(user: Principal, f: AnalyticsFilter): Promise<Analytics> {
  const sessions = await sessionsInScope(user, f);
  const ids = sessions.map((s) => s._id);
  const company = oid(user.id);
  const p = periodOf(f);
  const base = { companyId: company, sessionId: { $in: ids } };

  const [respAgg, issuedAgg, redeemedInPeriod, responses, redemptionRows] = await Promise.all([
    EngagementResponse.aggregate<{ _id: Types.ObjectId; n: number; rated: number; sum: number; versions: number[] }>([
      { $match: { ...base, ...between('submittedAt', p) } },
      { $group: { _id: '$sessionId', n: { $sum: 1 }, rated: { $sum: { $cond: [{ $ne: ['$rating', null] }, 1, 0] } }, sum: { $sum: { $ifNull: ['$rating', 0] } }, versions: { $addToSet: '$surveyVersion' } } },
    ]),
    EngagementCoupon.aggregate<{ _id: Types.ObjectId; issued: number; redeemed: number }>([
      { $match: { ...base, ...between('issuedAt', p) } },
      { $group: { _id: '$sessionId', issued: { $sum: 1 }, redeemed: { $sum: { $cond: [{ $eq: ['$status', 'redeemed'] }, 1, 0] } } } },
    ]),
    EngagementCoupon.aggregate<{ _id: Types.ObjectId; n: number }>([
      { $match: { ...base, status: 'redeemed', ...between('redeemedAt', p) } },
      { $group: { _id: '$sessionId', n: { $sum: 1 } } },
    ]),
    EngagementResponse.find({ ...base, ...between('submittedAt', p) }).sort({ submittedAt: 1 }).limit(MAX_RESPONSES + 1).select('sessionId surveyId submittedAt answers rating').lean(),
    EngagementCoupon.find({ ...base, status: 'redeemed', ...between('redeemedAt', p) }).select('sessionId redeemedAt redeemedBy issuedAt').limit(MAX_RESPONSES).lean(),
  ]);
  const truncated = responses.length > MAX_RESPONSES;
  if (truncated) responses.pop();

  const byResp = new Map(respAgg.map((r) => [String(r._id), r]));
  const byIssued = new Map(issuedAgg.map((r) => [String(r._id), r]));
  const byRedeemedIn = new Map(redeemedInPeriod.map((r) => [String(r._id), r.n]));

  const rows: SessionMetrics[] = sessions.map((s) => {
    const r = byResp.get(String(s._id));
    const c = byIssued.get(String(s._id));
    const n = r?.n ?? 0;
    return {
      id: String(s._id),
      name: s.name,
      storeName: s.stand.storeName,
      city: s.stand.city,
      status: s.status,
      campaignId: String(s.campaignId),
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      target: s.target,
      surveyVersion: s.surveyVersion,
      responses: n,
      progress: round(n / s.target),
      couponsIssued: c?.issued ?? 0,
      couponsRedeemed: c?.redeemed ?? 0,
      redemptionRate: rate(c?.redeemed ?? 0, c?.issued ?? 0),
      avgRating: r && r.rated > 0 ? round(r.sum / r.rated, 2) : null,
      ratingCount: r?.rated ?? 0,
      redemptionsInPeriod: byRedeemedIn.get(String(s._id)) ?? 0,
      isDemo: !!s.isDemo,
    };
  });

  const sum = (k: 'responses' | 'couponsIssued' | 'couponsRedeemed' | 'redemptionsInPeriod' | 'ratingCount') => rows.reduce((a, r) => a + r[k], 0);
  const ratedSum = respAgg.reduce((a, r) => a + r.sum, 0);
  const ratedN = sum('ratingCount');
  const totals = {
    sessions: rows.length,
    responses: sum('responses'),
    couponsIssued: sum('couponsIssued'),
    couponsRedeemed: sum('couponsRedeemed'),
    redemptionRate: rate(sum('couponsRedeemed'), sum('couponsIssued')),
    redemptionsInPeriod: sum('redemptionsInPeriod'),
    avgRating: ratedN > 0 ? round(ratedSum / ratedN, 2) : null,
    ratingCount: ratedN,
  };

  // Distributions only merge versions whose question definition is identical (same type and option ids).
  const surveyIds = [...new Set(responses.map((r) => String(r.surveyId)))];
  const surveys = await EngagementSurvey.find({ _id: { $in: surveyIds.map(oid) } }).select('questions version').lean();
  const surveyById = new Map(surveys.map((s) => [String(s._id), s]));
  const dist = new Map<string, Distribution>();
  const ratingSigs = new Set<string>();
  for (const r of responses) {
    const sv = surveyById.get(String(r.surveyId));
    if (!sv) continue;
    for (const a of r.answers) {
      const q: Question | undefined = sv.questions.find((x) => x.id === a.questionId);
      if (!q || q.type === 'text') continue;
      const sig = questionSignature(q);
      if (q.metric) ratingSigs.add(sig);
      const key = `${q.id}:${sig}`;
      let d = dist.get(key);
      if (!d) {
        const options = q.type === 'rating' ? Array.from({ length: RATING_MAX }, (_, i) => ({ id: String(i + 1), label: String(i + 1), count: 0, share: null as number | null })) : q.options.map((o) => ({ id: o.id, label: o.label, count: 0, share: null as number | null }));
        d = { questionId: q.id, prompt: q.prompt, type: q.type, versions: [], answered: 0, options };
        dist.set(key, d);
      }
      if (!d.versions.includes(sv.version)) d.versions.push(sv.version);
      d.answered++;
      for (const choice of q.type === 'rating' ? [String(a.n)] : (a.c ?? [])) {
        const o = d.options.find((x) => x.id === choice);
        if (o) o.count++;
      }
    }
  }
  const distributions = [...dist.values()].map((d) => ({ ...d, versions: d.versions.sort((a, b) => a - b), options: d.options.map((o) => ({ ...o, share: rate(o.count, d.answered) })) }));

  // Trend per UTC day.
  const days = new Map<string, { responses: number; couponsIssued: number; redemptions: number }>();
  const bump = (d: Date, k: 'responses' | 'couponsIssued' | 'redemptions') => {
    const key = dayString(d);
    const e = days.get(key) ?? { responses: 0, couponsIssued: 0, redemptions: 0 };
    e[k]++;
    days.set(key, e);
  };
  for (const r of responses) bump(r.submittedAt, 'responses');
  const issuedDocs = await EngagementCoupon.find({ ...base, ...between('issuedAt', p) }).select('issuedAt').limit(MAX_RESPONSES).lean();
  for (const c of issuedDocs) bump(c.issuedAt, 'couponsIssued');
  for (const c of redemptionRows) if (c.redeemedAt) bump(c.redeemedAt, 'redemptions');
  const trend = [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, v]) => ({ day, ...v }));

  const anomalies: AnomalyFlag[] = [];
  for (const s of sessions) {
    anomalies.push(...responseFlags(String(s._id), responses.filter((r) => String(r.sessionId) === String(s._id))));
    anomalies.push(...redemptionFlags(String(s._id), redemptionRows.filter((r) => String(r.sessionId) === String(s._id) && r.redeemedAt && r.redeemedBy).map((r) => ({ redeemedAt: r.redeemedAt!, redeemedBy: String(r.redeemedBy) }))));
  }

  const withRating = rows.filter((r) => r.ratingCount > 0).length;
  return {
    filter: f,
    generatedAt: new Date().toISOString(),
    totals,
    sessions: rows,
    trend,
    distributions,
    ratingComparability: withRating === 0 ? 'none' : ratingSigs.size <= 1 && withRating === rows.length ? 'comparable' : 'partial',
    anomalies,
    truncated,
    demo: rows.some((r) => r.isDemo),
  };
}

/** Raw responses of one session for the brand (newest first), keyset-paginated. */
export async function listResponses(user: Principal, sessionId: string, q: { limit: number; before?: string }) {
  const rows = await EngagementResponse.find({ $and: [{ sessionId: oid(sessionId) }, companyScope(user), ...(q.before ? [{ _id: { $lt: oid(q.before) } }] : [])] })
    .sort({ _id: -1 })
    .limit(q.limit + 1)
    .lean();
  const page = rows.slice(0, q.limit);
  return {
    items: page.map((r) => ({ id: String(r._id), submittedAt: r.submittedAt.toISOString(), surveyVersion: r.surveyVersion, rating: r.rating ?? null, couponOutcome: r.couponOutcome, source: r.source ?? 'public', variantKey: r.variantKey ?? null, answers: r.answers })),
    next: rows.length > q.limit ? String(page[page.length - 1]._id) : null,
  };
}
