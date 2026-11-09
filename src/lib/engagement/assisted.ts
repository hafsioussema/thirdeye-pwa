import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { EngagementResponse } from '@/models/EngagementResponse';
import { EngagementSurvey } from '@/models/EngagementSurvey';
import { oid, sessionFor } from './scope';
import { variantsOf } from './experiments';
import { publicQuestion } from './participation';
import { type RawAnswers, validateAnswers } from './survey-schema';
import type { VariantKey } from './constants';

/**
 * Assisted capture: a promoter types a customer's answers on their own device, possibly with no network, and the entries are
 * uploaded later. What this deliberately does NOT do: promise, issue or redeem a coupon. A coupon is an entitlement the server
 * grants to someone who is holding the phone (the public flow); offline there is nobody to give it to and no way to know the
 * stock. Assisted answers are feedback only (`couponOutcome: none_assisted`), so nothing can expire or run out before the sync.
 * Every upload is idempotent per `entryId`, and every entry keeps the survey VERSION that was on screen.
 */
const GRACE_MS = 10 * 60_000;

export interface CaptureDefinition {
  session: { id: string; name: string; status: string; startsAt: string; endsAt: string };
  serverTime: string;
  /** One element, or two with an A/B experiment (the device picks one at random per entry and sends it back). */
  variants: { key: VariantKey | null; surveyId: string; survey: { title: string; description: string; locale: string; questions: ReturnType<typeof publicQuestion>[] } }[];
}

const CAPTURING = ['live', 'paused', 'closed'];

/** What the device needs to take answers: the pinned survey version(s) of a session it may operate. */
export async function captureDefinition(user: Principal, sessionId: string): Promise<CaptureDefinition> {
  const { session } = await sessionFor(user, sessionId, 'operate');
  if (!['scheduled', ...CAPTURING].includes(session.status)) throw new HttpError(409, 'This session is not available for capture', 'SESSION_NOT_ACCEPTING');
  const experiment = variantsOf(session);
  const wanted = experiment ? experiment.map((v) => ({ key: v.key as VariantKey | null, surveyId: v.surveyId })) : [{ key: null, surveyId: session.surveyId }];
  const surveys = await EngagementSurvey.find({ _id: { $in: wanted.map((w) => w.surveyId) } }).lean();
  return {
    session: { id: String(session._id), name: session.name, status: session.status, startsAt: session.startsAt.toISOString(), endsAt: session.endsAt.toISOString() },
    serverTime: new Date().toISOString(),
    variants: wanted.flatMap((w) => {
      const sv = surveys.find((x) => String(x._id) === String(w.surveyId));
      return sv ? [{ key: w.key, surveyId: String(sv._id), survey: { title: sv.title, description: sv.description, locale: sv.locale, questions: sv.questions.map(publicQuestion) } }] : [];
    }),
  };
}

export interface AssistedEntry {
  entryId: string;
  surveyId: string;
  variantKey: VariantKey | null;
  capturedAt: Date;
  answers: RawAnswers;
}
export type AssistedStatus = 'saved' | 'duplicate' | 'rejected';
export type AssistedReason = 'SESSION_NOT_ACCEPTING' | 'VERSION_MISMATCH' | 'OUTSIDE_WINDOW' | 'ANSWERS_INVALID';
export interface AssistedResult {
  entryId: string;
  status: AssistedStatus;
  reason?: AssistedReason;
}

/** Stores a batch. Each entry gets its own verdict, so one bad entry never blocks the others, and a retried batch is harmless. */
export async function syncAssisted(user: Principal, sessionId: string, entries: AssistedEntry[], now = new Date()): Promise<{ results: AssistedResult[] }> {
  const { session } = await sessionFor(user, sessionId, 'operate');
  const experiment = variantsOf(session);
  const results: AssistedResult[] = [];
  for (const e of entries) {
    const reject = (reason: AssistedReason): AssistedResult => ({ entryId: e.entryId, status: 'rejected', reason });
    if (!CAPTURING.includes(session.status)) { results.push(reject('SESSION_NOT_ACCEPTING')); continue; }
    // The device must have shown exactly the version(s) this session pins.
    const expected = experiment ? experiment.find((v) => v.key === e.variantKey) : e.variantKey === null ? { surveyId: session.surveyId, key: null } : undefined;
    if (!expected || String(expected.surveyId) !== e.surveyId) { results.push(reject('VERSION_MISMATCH')); continue; }
    // Captured during the session (with a little slack), and not in the future: a device clock cannot back-date into history.
    const t = e.capturedAt.getTime();
    if (t < session.startsAt.getTime() - GRACE_MS || t > session.endsAt.getTime() + GRACE_MS || t > now.getTime() + 2 * 60_000) { results.push(reject('OUTSIDE_WINDOW')); continue; }
    const survey = await EngagementSurvey.findById(expected.surveyId).lean();
    const checked = survey ? validateAnswers(survey.questions, e.answers) : null;
    if (!survey || !checked || !checked.ok) { results.push(reject('ANSWERS_INVALID')); continue; }
    const metric = survey.questions.find((q) => q.metric === 'overall_rating');
    const rating = metric ? (checked.answers.find((a) => a.questionId === metric.id)?.n ?? null) : null;
    try {
      await EngagementResponse.create({
        companyId: session.companyId,
        sessionId: session._id,
        campaignId: session.campaignId,
        surveyId: survey._id,
        surveySeriesId: survey.seriesId,
        surveyVersion: survey.version,
        submissionKey: e.entryId,
        variantKey: experiment ? e.variantKey : null,
        answers: checked.answers,
        rating,
        couponOutcome: 'none_assisted',
        source: 'assisted',
        assistedBy: oid(user.id),
        submittedAt: e.capturedAt,
      });
      results.push({ entryId: e.entryId, status: 'saved' });
    } catch (err) {
      if ((err as { code?: number }).code !== 11000) throw err;
      results.push({ entryId: e.entryId, status: 'duplicate' }); // already uploaded by an earlier attempt
    }
  }
  audit('engagement.assisted.sync', { actorId: user.id, sessionId, saved: results.filter((r) => r.status === 'saved').length, rejected: results.filter((r) => r.status === 'rejected').length });
  return { results };
}
