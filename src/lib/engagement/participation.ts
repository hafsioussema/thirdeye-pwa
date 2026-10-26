import { Types } from 'mongoose';
import { HttpError } from '../http/errors';
import { dayString } from '../teams/days';
import { EngagementCoupon, type EngagementCouponDoc } from '@/models/EngagementCoupon';
import { EngagementIncentive, type EngagementIncentiveDoc } from '@/models/EngagementIncentive';
import { EngagementResponse, type EngagementResponseDoc } from '@/models/EngagementResponse';
import { EngagementSession, type EngagementSessionDoc } from '@/models/EngagementSession';
import { EngagementSurvey, type EngagementSurveyDoc } from '@/models/EngagementSurvey';
import type { CouponOutcome } from './constants';
import { assign, incentiveFor } from './experiments';
import { isAccepting } from './sessions';
import { type Question, type RawAnswers, validateAnswers } from './survey-schema';
import { codeLookup, couponCode, formatCode, looksLikeParticipationToken, normalizeCode, sessionIdOf, verifyParticipationToken } from './tokens';

/**
 * The public side: what a customer sees and does with the QR of a session, with no account.
 *
 * Retry protection is NOT participant uniqueness. `submissionKey` (random per page load) makes sending the same
 * submission twice harmless: the second call returns the first result. It cannot stop one person from opening the page
 * again and answering again, and nothing here claims it can. The real limits are the per-IP and per-session rate limits
 * on the route and the offer's quantity.
 */

const DAY = 86_400_000;
const NOT_FOUND = () => new HttpError(404, 'Not Found');
const MAX_ISSUE_ATTEMPTS = 40;

export type ParticipationState = 'open' | 'not_started' | 'paused' | 'ended' | 'closed';

/** Loads the session behind a public link. A malformed, forged, revoked (rotated) or unknown link is one and the same 404. */
export async function sessionFromToken(token: string): Promise<EngagementSessionDoc> {
  if (!looksLikeParticipationToken(token)) throw NOT_FOUND();
  const session = await EngagementSession.findById(sessionIdOf(token)).lean();
  if (!session || !verifyParticipationToken(token, session.linkVersion) || session.status === 'draft' || session.status === 'archived') throw NOT_FOUND();
  return session;
}

export function stateOf(s: EngagementSessionDoc, now = new Date()): ParticipationState {
  if (s.status === 'closed') return 'closed';
  if (s.status === 'paused') return 'paused';
  if (s.status === 'scheduled') return 'not_started';
  if (now > s.endsAt) return 'ended';
  if (now < s.startsAt) return 'not_started';
  return isAccepting(s, now) ? 'open' : 'not_started';
}

export const publicQuestion = (q: Question) => ({
  id: q.id,
  type: q.type,
  prompt: q.prompt,
  required: q.required,
  options: q.options,
  ...(q.maxSelect !== undefined && { maxSelect: q.maxSelect }),
  ...(q.maxLength !== undefined && { maxLength: q.maxLength }),
  ...(q.showIf && { showIf: q.showIf }),
  ...(q.image && { image: q.image }),
});

const endOfDay = (d: Date) => new Date(d.getTime() + DAY - 1);

/** True when a coupon can still be issued for the offer right now (state only; stock is checked at issuance). */
function offerOpen(o: EngagementIncentiveDoc | null, now: Date) {
  return !!o && o.status === 'active' && now >= o.validFrom && now <= endOfDay(o.validTo);
}

export interface PublicParticipationView {
  state: ParticipationState;
  survey: null | { title: string; description: string; locale: string; questions: ReturnType<typeof publicQuestion>[] };
  offer: null | { title: string; productLabel: string; discount: number; validTo: string; available: boolean };
}

/** Only what a participant needs. No company, campaign, store, counters, targets or internal ids. */
export async function publicView(token: string, assignmentKey?: string, now = new Date()): Promise<PublicParticipationView> {
  const session = await sessionFromToken(token);
  const state = stateOf(session, now);
  if (state !== 'open') return { state, survey: null, offer: null };
  // With an A/B experiment the visitor sees their stable variant; the page never says there is an experiment.
  const variant = assign(session, assignmentKey);
  const incentiveId = variant ? variant.incentiveId : (session.incentiveId ?? null);
  const [survey, offer] = await Promise.all([
    EngagementSurvey.findById(variant?.surveyId ?? session.surveyId).lean(),
    incentiveId ? EngagementIncentive.findById(incentiveId).lean() : null,
  ]);
  if (!survey) throw NOT_FOUND();
  let available = false;
  if (offer && offerOpen(offer, now)) available = (await EngagementCoupon.countDocuments({ incentiveId: offer._id })) < offer.maxQuantity;
  return {
    state,
    survey: { title: survey.title, description: survey.description, locale: survey.locale, questions: survey.questions.map(publicQuestion) },
    offer: offer && offerOpen(offer, now) ? { title: offer.title, productLabel: offer.productLabel, discount: offer.discount, validTo: dayString(offer.validTo), available } : null,
  };
}

export interface CouponPublicView {
  code: string;
  status: 'valid' | 'redeemed' | 'expired' | 'suspended';
  title: string;
  productLabel: string;
  discount: number;
  redemptionInstructions: string;
  expiresAt: string;
  redeemedAt: string | null;
}

export function couponStatus(c: Pick<EngagementCouponDoc, 'status' | 'expiresAt'>, offerStatus: string | undefined, now = new Date()): CouponPublicView['status'] {
  if (c.status === 'redeemed') return 'redeemed';
  if (now > c.expiresAt) return 'expired';
  if (offerStatus === 'suspended') return 'suspended';
  return 'valid';
}

export async function couponPublicView(c: EngagementCouponDoc, now = new Date()): Promise<CouponPublicView> {
  const offer = await EngagementIncentive.findById(c.incentiveId).select('status').lean();
  return {
    code: formatCode(couponCode(String(c._id))),
    status: couponStatus(c, offer?.status, now),
    title: c.terms.title,
    productLabel: c.terms.productLabel,
    discount: c.terms.discount,
    redemptionInstructions: c.terms.redemptionInstructions,
    expiresAt: c.expiresAt.toISOString(),
    redeemedAt: c.redeemedAt?.toISOString() ?? null,
  };
}

/** The coupon behind a code (customer's page), or 404. */
export async function couponByCode(code: string): Promise<EngagementCouponDoc> {
  const normal = normalizeCode(code);
  if (!normal) throw NOT_FOUND();
  const c = await EngagementCoupon.findOne({ lookup: codeLookup(normal) }).lean();
  if (!c) throw NOT_FOUND();
  return c;
}

export interface SubmissionResult {
  received: true;
  outcome: Exclude<CouponOutcome, 'pending'>;
  coupon: CouponPublicView | null;
}

async function resultOf(response: EngagementResponseDoc): Promise<SubmissionResult> {
  const outcome = response.couponOutcome as SubmissionResult['outcome'];
  if (outcome !== 'issued') return { received: true, outcome, coupon: null };
  const c = await EngagementCoupon.findOne({ responseId: response._id }).lean();
  return { received: true, outcome, coupon: c ? await couponPublicView(c) : null };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Where the unique index said no: which constraint. */
const violated = (e: unknown, field: string) => (e as { code?: number; keyPattern?: Record<string, number> }).code === 11000 && !!(e as { keyPattern?: Record<string, number> }).keyPattern?.[field];

/**
 * Gives the response its coupon, or records why not. Safe to call any number of times, concurrently, for the same
 * response (a retry, a recovery sweep): the unique indexes decide, never a read-then-write.
 *
 *  - `responseId` unique: one coupon per submission, ever.
 *  - `(incentiveId, serial)` unique with serial <= maxQuantity: the offer can never issue more than its quantity,
 *    whatever the concurrency, and with no transaction (the supported MongoDB deployment is a single node).
 *  - A crash between the response insert and this function leaves `couponOutcome: 'pending'`; the customer's retry (same
 *    submissionKey) or `recoverPending` runs it again and ends in the same state.
 */
export async function settleCoupon(response: EngagementResponseDoc, session: EngagementSessionDoc, now = new Date()): Promise<SubmissionResult> {
  if (response.couponOutcome !== 'pending') return resultOf(response);

  const finish = async (outcome: Exclude<CouponOutcome, 'pending'>) => {
    // Conditional on "still pending": whoever settles first wins, everybody else reads the stored outcome.
    await EngagementResponse.updateOne({ _id: response._id, couponOutcome: 'pending' }, { $set: { couponOutcome: outcome } });
    return resultOf({ ...response, couponOutcome: (await EngagementResponse.findById(response._id).select('couponOutcome').lean())!.couponOutcome });
  };

  if (await EngagementCoupon.exists({ responseId: response._id })) return finish('issued');
  const incentiveId = incentiveFor(session, response.variantKey);
  if (!incentiveId) return finish('none_no_offer');
  const offer = await EngagementIncentive.findById(incentiveId).lean();
  if (!offerOpen(offer, now)) return finish('none_unavailable');

  for (let attempt = 0; attempt < MAX_ISSUE_ATTEMPTS; attempt++) {
    const top = await EngagementCoupon.findOne({ incentiveId: offer!._id }).sort({ serial: -1 }).select('serial').lean();
    const serial = (top?.serial ?? 0) + 1;
    if (serial > offer!.maxQuantity) return finish('none_exhausted');
    const _id = new Types.ObjectId();
    const lifetime = offer!.eligibility?.couponValidDays;
    const expiresAt = new Date(Math.min(endOfDay(offer!.validTo).getTime(), lifetime ? now.getTime() + lifetime * DAY : Infinity));
    try {
      await EngagementCoupon.create({
        _id,
        companyId: response.companyId,
        campaignId: response.campaignId,
        sessionId: response.sessionId,
        responseId: response._id,
        incentiveId: offer!._id,
        variantKey: response.variantKey ?? null,
        serial,
        lookup: codeLookup(couponCode(String(_id))),
        terms: { title: offer!.title, productLabel: offer!.productLabel, discount: offer!.discount, redemptionInstructions: offer!.redemptionInstructions, termsRevision: offer!.termsRevision },
        issuedAt: now,
        expiresAt,
      });
      return finish('issued');
    } catch (e) {
      if (violated(e, 'responseId')) return finish('issued'); // a concurrent call already issued this submission's coupon
      if (!violated(e, 'serial')) throw e;
      await sleep(Math.random() * 12); // someone took that serial: look again
    }
  }
  throw new HttpError(503, 'Busy, please try again', 'COUPON_BUSY'); // the response stays pending; the same retry completes it
}

/**
 * A customer submits. Order matters: an already-stored submission answers first (even after the session closed), then
 * the session must be open, then the answers are checked against the exact version shown.
 */
export async function submitResponse(token: string, body: { submissionKey: string; assignmentKey?: string; answers: RawAnswers }, now = new Date()): Promise<SubmissionResult> {
  const session = await sessionFromToken(token);
  const existing = await EngagementResponse.findOne({ sessionId: session._id, submissionKey: body.submissionKey }).lean();
  if (existing) return settleCoupon(existing, session, now);

  const state = stateOf(session, now);
  if (state !== 'open') throw new HttpError(409, 'This session is not accepting answers', `PARTICIPATION_${state.toUpperCase()}`);
  if (session.experiment && !body.assignmentKey) throw new HttpError(400, 'assignmentKey is required for this session', 'ASSIGNMENT_REQUIRED');
  const variant = assign(session, body.assignmentKey);
  const survey: EngagementSurveyDoc | null = await EngagementSurvey.findById(variant?.surveyId ?? session.surveyId).lean();
  if (!survey) throw NOT_FOUND();

  const checked = validateAnswers(survey.questions, body.answers);
  if (!checked.ok) throw new HttpError(400, `Invalid answers: ${checked.errors.map((e) => `${e.questionId} (${e.code})`).join(', ')}`, 'ANSWERS_INVALID');
  const metric = survey.questions.find((q) => q.metric === 'overall_rating');
  const rating = metric ? (checked.answers.find((a) => a.questionId === metric.id)?.n ?? null) : null;

  let response: EngagementResponseDoc;
  try {
    response = (
      await EngagementResponse.create({
        companyId: session.companyId,
        sessionId: session._id,
        campaignId: session.campaignId,
        surveyId: survey._id,
        surveySeriesId: survey.seriesId,
        surveyVersion: survey.version,
        submissionKey: body.submissionKey,
        variantKey: variant?.key ?? null,
        answers: checked.answers,
        rating,
        couponOutcome: 'pending',
        submittedAt: now,
      })
    ).toObject();
  } catch (e) {
    if (!violated(e, 'submissionKey')) throw e;
    // The same submission arrived twice at once: both end up with the one stored response.
    response = (await EngagementResponse.findOne({ sessionId: session._id, submissionKey: body.submissionKey }).lean())!;
  }
  return settleCoupon(response, session, now);
}

/** Finishes the coupons of submissions interrupted before settling (older than a minute). Returns how many it settled. */
export async function recoverPending(now = new Date(), limit = 50): Promise<number> {
  const stale = await EngagementResponse.find({ couponOutcome: 'pending', createdAt: { $lt: new Date(now.getTime() - 60_000) } }).limit(limit).lean();
  let done = 0;
  for (const r of stale) {
    const session = await EngagementSession.findById(r.sessionId).lean();
    if (!session) continue;
    try {
      await settleCoupon(r, session, now);
      done++;
    } catch {
      /* still busy: the next sweep or the customer's retry will settle it */
    }
  }
  return done;
}
