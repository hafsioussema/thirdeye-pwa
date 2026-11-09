import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { Role } from '../auth/roles';
import { HttpError } from '../http/errors';
import { dayString } from '../teams/days';
import { EngagementAccess } from '@/models/EngagementAccess';
import { EngagementCoupon } from '@/models/EngagementCoupon';
import { EngagementIncentive } from '@/models/EngagementIncentive';
import { EngagementResponse } from '@/models/EngagementResponse';
import { EngagementSession, type EngagementSessionDoc } from '@/models/EngagementSession';
import { EngagementSurvey } from '@/models/EngagementSurvey';
import { User } from '@/models/User';
import { acceptedStand, ownCampaign } from './adapters';
import { findEligibleUser, grantPromoter } from './access';
import { type AccessPermission, LIMITS, type SessionStatus } from './constants';
import { companyScope, grantedSessionIds, isBrand, NOT_FOUND, oid, sessionFor, validId } from './scope';
import { buildExperiment, type ExperimentInput } from './experiments';
import { participationToken } from './tokens';

const DAY = 86_400_000;

export interface SessionCounters {
  responses: number;
  couponsIssued: number;
  couponsRedeemed: number;
}

/** What the brand sees. */
export interface SessionView {
  id: string;
  name: string;
  campaignId: string;
  campaignSpaceId: string;
  stand: EngagementSessionDoc['stand'];
  promoter: { id: string; name: string; email: string } | null;
  survey: { id: string; title: string; version: number; status: string } | null;
  incentive: { id: string; title: string; status: string } | null;
  startsAt: string;
  endsAt: string;
  target: number;
  status: SessionStatus;
  /** true only when participation is open right now (live and inside the dates). */
  accepting: boolean;
  openedAt: string | null;
  closedAt: string | null;
  counters: SessionCounters;
  /** A/B experiment: variant A is the session's own survey and offer, this describes variant B. */
  experiment: { name: string; labelA: string; labelB: string; survey: { id: string; title: string; version: number } | null; incentive: { id: string; title: string } | null } | null;
  createdAt: string;
}

/** What a promoter, project manager or venue sees: a briefing and operational counters, nothing else. */
export interface BriefingView {
  id: string;
  name: string;
  stand: { name: string; storeName: string; city: string };
  surveyTitle: string | null;
  offer: { title: string; discount: number; productLabel: string; redemptionInstructions: string; validTo: string } | null;
  startsAt: string;
  endsAt: string;
  target: number;
  status: SessionStatus;
  accepting: boolean;
  permissions: AccessPermission[];
  counters: SessionCounters;
  /** True when the session runs an A/B test: customers may get different offers, so no single offer is shown or promised. */
  abTest: boolean;
}

export const isAccepting = (s: Pick<EngagementSessionDoc, 'status' | 'startsAt' | 'endsAt'>, now = new Date()) => s.status === 'live' && s.startsAt <= now && now <= s.endsAt;

export async function countersFor(companyId: unknown, ids: unknown[]): Promise<Map<string, SessionCounters>> {
  const out = new Map<string, SessionCounters>(ids.map((id) => [String(id), { responses: 0, couponsIssued: 0, couponsRedeemed: 0 }]));
  if (!ids.length) return out;
  const [responses, coupons] = await Promise.all([
    EngagementResponse.aggregate<{ _id: unknown; n: number }>([{ $match: { companyId, sessionId: { $in: ids } } }, { $group: { _id: '$sessionId', n: { $sum: 1 } } }]),
    EngagementCoupon.aggregate<{ _id: unknown; issued: number; redeemed: number }>([
      { $match: { companyId, sessionId: { $in: ids } } },
      { $group: { _id: '$sessionId', issued: { $sum: 1 }, redeemed: { $sum: { $cond: [{ $eq: ['$status', 'redeemed'] }, 1, 0] } } } },
    ]),
  ]);
  for (const r of responses) out.get(String(r._id))!.responses = r.n;
  for (const c of coupons) Object.assign(out.get(String(c._id))!, { couponsIssued: c.issued, couponsRedeemed: c.redeemed });
  return out;
}

async function toViews(user: Principal, rows: EngagementSessionDoc[]): Promise<SessionView[]> {
  const [counters, promoters, surveys, incentives] = await Promise.all([
    countersFor(rows[0]?.companyId, rows.map((r) => r._id)),
    User.find({ _id: { $in: rows.map((r) => r.promoterId) } }).select('name email').lean(),
    EngagementSurvey.find({ _id: { $in: rows.flatMap((r) => [r.surveyId, ...(r.experiment ? [r.experiment.surveyId] : [])]) } }).select('title version status').lean(),
    EngagementIncentive.find({ _id: { $in: rows.flatMap((r) => [...(r.incentiveId ? [r.incentiveId] : []), ...(r.experiment?.incentiveId ? [r.experiment.incentiveId] : [])]) } }).select('title status').lean(),
  ]);
  const p = new Map(promoters.map((u) => [String(u._id), u]));
  const s = new Map(surveys.map((x) => [String(x._id), x]));
  const i = new Map(incentives.map((x) => [String(x._id), x]));
  const now = new Date();
  return rows.map((r) => {
    const pr = p.get(String(r.promoterId));
    const sv = s.get(String(r.surveyId));
    const inc = r.incentiveId ? i.get(String(r.incentiveId)) : undefined;
    return {
      id: String(r._id),
      name: r.name,
      campaignId: String(r.campaignId),
      campaignSpaceId: String(r.campaignSpaceId),
      stand: r.stand,
      promoter: pr ? { id: String(pr._id), name: pr.name, email: pr.email } : null,
      survey: sv ? { id: String(sv._id), title: sv.title, version: sv.version, status: sv.status } : null,
      incentive: inc ? { id: String(inc._id), title: inc.title, status: inc.status } : null,
      startsAt: r.startsAt.toISOString(),
      endsAt: r.endsAt.toISOString(),
      target: r.target,
      status: r.status,
      accepting: isAccepting(r, now),
      openedAt: r.openedAt?.toISOString() ?? null,
      closedAt: r.closedAt?.toISOString() ?? null,
      counters: counters.get(String(r._id))!,
      experiment: r.experiment
        ? {
            name: r.experiment.name,
            labelA: r.experiment.labelA,
            labelB: r.experiment.labelB,
            survey: s.get(String(r.experiment.surveyId)) ? { id: String(r.experiment.surveyId), title: s.get(String(r.experiment.surveyId))!.title, version: s.get(String(r.experiment.surveyId))!.version } : null,
            incentive: r.experiment.incentiveId && i.get(String(r.experiment.incentiveId)) ? { id: String(r.experiment.incentiveId), title: i.get(String(r.experiment.incentiveId))!.title } : null,
          }
        : null,
      createdAt: r.createdAt.toISOString(),
    };
  });
}

async function toBriefings(rows: { session: EngagementSessionDoc; permissions: AccessPermission[] }[]): Promise<BriefingView[]> {
  const sessions = rows.map((r) => r.session);
  const [byCompany, surveys, incentives] = await Promise.all([
    Promise.all([...new Set(sessions.map((s) => String(s.companyId)))].map(async (c) => [c, await countersFor(sessions.find((s) => String(s.companyId) === c)!.companyId, sessions.filter((s) => String(s.companyId) === c).map((s) => s._id))] as const)),
    EngagementSurvey.find({ _id: { $in: sessions.map((s) => s.surveyId) } }).select('title').lean(),
    EngagementIncentive.find({ _id: { $in: sessions.flatMap((s) => (s.incentiveId ? [s.incentiveId] : [])) } }).lean(),
  ]);
  const counters = new Map(byCompany.flatMap(([, m]) => [...m]));
  const sv = new Map(surveys.map((x) => [String(x._id), x.title]));
  const inc = new Map(incentives.map((x) => [String(x._id), x]));
  const now = new Date();
  return rows.map(({ session: s, permissions }) => {
    // With an A/B test the offer differs per customer: the briefing must not state one.
    const o = s.incentiveId && !s.experiment ? inc.get(String(s.incentiveId)) : undefined;
    return {
      id: String(s._id),
      name: s.name,
      stand: { name: s.stand.name, storeName: s.stand.storeName, city: s.stand.city },
      surveyTitle: sv.get(String(s.surveyId)) ?? null,
      offer: o ? { title: o.title, discount: o.discount, productLabel: o.productLabel, redemptionInstructions: o.redemptionInstructions, validTo: dayString(o.validTo) } : null,
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      target: s.target,
      status: s.status,
      accepting: isAccepting(s, now),
      permissions,
      counters: counters.get(String(s._id))!,
      abTest: !!s.experiment,
    };
  });
}

export async function listSessions(user: Principal, q: { status?: SessionStatus; campaignId?: string }): Promise<SessionView[]> {
  const filters: Record<string, unknown>[] = [companyScope(user)];
  if (q.status) filters.push({ status: q.status });
  if (q.campaignId) filters.push({ campaignId: oid(q.campaignId) });
  const rows = await EngagementSession.find({ $and: filters }).sort({ startsAt: -1 }).limit(300).lean();
  return rows.length ? toViews(user, rows) : [];
}

/** The sessions a non-brand user holds a grant on, as briefings. */
export async function mySessions(user: Principal): Promise<BriefingView[]> {
  const grants = await EngagementAccess.find({ userId: user.id, revokedAt: null }).lean();
  if (!grants.length) return [];
  const sessions = await EngagementSession.find({ _id: { $in: grants.map((g) => g.sessionId) }, status: { $ne: 'archived' } }).sort({ startsAt: -1 }).limit(100).lean();
  const perm = new Map(grants.map((g) => [String(g.sessionId), g.permissions]));
  const rows = sessions
    .filter((s) => user.role !== Role.HYPERMARKET || s.stand.hypermarketId === user.id)
    .map((session) => ({ session, permissions: perm.get(String(session._id)) ?? [] }));
  return rows.length ? toBriefings(rows) : [];
}

export async function sessionDetail(user: Principal, id: string): Promise<{ owner: SessionView } | { briefing: BriefingView; participationPath: string | null }> {
  const access = await sessionFor(user, id, 'redeem').catch(async (e) => {
    if (isBrand(user)) throw e;
    return sessionFor(user, id, 'operate');
  });
  if (access.mode === 'owner') return { owner: (await toViews(user, [access.session]))[0] };
  const [briefing] = await toBriefings([{ session: access.session, permissions: access.permissions }]);
  const canShare = access.permissions.includes('operate') && access.session.status !== 'archived';
  return { briefing, participationPath: canShare ? `/participer/${participationToken(id, access.session.linkVersion)}` : null };
}

/** The participation link of a session, for whoever may operate it. */
export async function participationPath(user: Principal, id: string): Promise<string> {
  const { session } = await sessionFor(user, id, 'operate');
  if (session.status === 'archived') throw new HttpError(409, 'The session is archived', 'SESSION_ARCHIVED');
  return `/participer/${participationToken(id, session.linkVersion)}`;
}

type Refs = { campaignId: string; campaignSpaceId: string; surveyId: string; incentiveId: string | null; startsAt: Date; endsAt: Date };

/** Everything a session points at must belong to the brand, be coherent with the campaign and fit the booked stand. */
async function validateRefs(user: Principal, r: Refs) {
  if (r.endsAt <= r.startsAt) throw new HttpError(400, 'endsAt must be after startsAt', 'VALIDATION_ERROR');
  if (r.endsAt.getTime() - r.startsAt.getTime() > LIMITS.sessionDays * DAY) throw new HttpError(400, `A session lasts at most ${LIMITS.sessionDays} days`, 'VALIDATION_ERROR');
  const space = await acceptedStand(user, r.campaignId, r.campaignSpaceId);
  if (r.startsAt < space.from || r.endsAt > new Date(space.to.getTime() + DAY)) {
    throw new HttpError(409, `The session must fit the booked stand period (${dayString(space.from)} to ${dayString(space.to)})`, 'SESSION_OUTSIDE_BOOKING');
  }
  if (!validId(r.surveyId)) throw NOT_FOUND();
  const survey = await EngagementSurvey.findOne({ $and: [{ _id: r.surveyId }, companyScope(user)] }).lean();
  if (!survey) throw NOT_FOUND();
  if (survey.status !== 'published') throw new HttpError(409, 'The survey version must be published', 'SURVEY_NOT_PUBLISHED');
  if (survey.campaignId && String(survey.campaignId) !== r.campaignId) throw new HttpError(409, 'This survey belongs to another campaign', 'SURVEY_CAMPAIGN_MISMATCH');
  let incentive = null;
  if (r.incentiveId) {
    if (!validId(r.incentiveId)) throw NOT_FOUND();
    incentive = await EngagementIncentive.findOne({ $and: [{ _id: r.incentiveId }, companyScope(user)] }).lean();
    if (!incentive) throw NOT_FOUND();
    if (String(incentive.campaignId) !== r.campaignId) throw new HttpError(409, 'This offer belongs to another campaign', 'INCENTIVE_CAMPAIGN_MISMATCH');
    if (incentive.status === 'archived') throw new HttpError(409, 'This offer is archived', 'INCENTIVE_ARCHIVED');
  }
  return { space, survey, incentive };
}

export async function createSession(user: Principal, b: { name: string; campaignId: string; campaignSpaceId: string; surveyId: string; incentiveId: string | null; promoterEmail: string; startsAt: Date; endsAt: Date; target: number; experiment?: ExperimentInput | null }) {
  await ownCampaign(user, b.campaignId);
  const { space, survey } = await validateRefs(user, b);
  const promoter = await findEligibleUser(b.promoterEmail, ['operate']);
  if (promoter.role !== Role.SALES_PROMOTER) throw new HttpError(404, 'No eligible account with this e-mail', 'ACCOUNT_NOT_ELIGIBLE');
  const experiment = b.experiment ? await buildExperiment(user, { campaignId: b.campaignId, surveyId: b.surveyId, incentiveId: b.incentiveId }, b.experiment) : null;
  const doc = await EngagementSession.create({
    companyId: oid(user.id),
    createdBy: oid(user.id),
    campaignId: oid(b.campaignId),
    experiment,
    name: b.name,
    campaignSpaceId: space.id,
    stand: space.stand,
    promoterId: promoter._id,
    surveyId: survey._id,
    surveySeriesId: survey.seriesId,
    surveyVersion: survey.version,
    incentiveId: b.incentiveId ? oid(b.incentiveId) : null,
    startsAt: b.startsAt,
    endsAt: b.endsAt,
    target: b.target,
    status: 'draft',
  });
  await grantPromoter(doc, promoter._id, user.id);
  audit('engagement.session.create', { actorId: user.id, sessionId: String(doc._id) });
  return (await toViews(user, [doc.toObject()]))[0];
}

/** Draft: everything. Scheduled, live or paused: only name and target. Closed or archived: nothing. */
export async function updateSession(user: Principal, id: string, b: { name?: string; surveyId?: string; incentiveId?: string | null; startsAt?: Date; endsAt?: Date; target?: number; experiment?: ExperimentInput | null }) {
  const { session: s } = await sessionFor(user, id, 'owner');
  const light = Object.keys(b).every((k) => k === 'name' || k === 'target');
  const editable = s.status === 'draft' || (light && ['scheduled', 'live', 'paused'].includes(s.status));
  if (!editable) throw new HttpError(409, 'This session can no longer be edited in this state', 'SESSION_LOCKED');
  const next = {
    campaignId: String(s.campaignId),
    campaignSpaceId: String(s.campaignSpaceId),
    surveyId: b.surveyId ?? String(s.surveyId),
    incentiveId: b.incentiveId !== undefined ? b.incentiveId : s.incentiveId ? String(s.incentiveId) : null,
    startsAt: b.startsAt ?? s.startsAt,
    endsAt: b.endsAt ?? s.endsAt,
  };
  const set: Record<string, unknown> = {};
  if (b.name !== undefined) set.name = b.name;
  if (b.target !== undefined) set.target = b.target;
  if (!light) {
    const { survey } = await validateRefs(user, next);
    if (b.experiment !== undefined || s.experiment) {
      // Variant A follows the session's survey and offer, so an existing experiment is checked again against the new ones.
      const input: ExperimentInput | null = b.experiment !== undefined ? b.experiment : { name: s.experiment!.name, labelA: s.experiment!.labelA, labelB: s.experiment!.labelB, surveyId: String(s.experiment!.surveyId), incentiveId: s.experiment!.incentiveId ? String(s.experiment!.incentiveId) : null };
      set.experiment = input ? await buildExperiment(user, { campaignId: next.campaignId, surveyId: next.surveyId, incentiveId: next.incentiveId }, input) : null;
    }
    Object.assign(set, {
      surveyId: survey._id,
      surveySeriesId: survey.seriesId,
      surveyVersion: survey.version,
      incentiveId: next.incentiveId ? oid(next.incentiveId) : null,
      startsAt: next.startsAt,
      endsAt: next.endsAt,
    });
  }
  const row = await EngagementSession.findOneAndUpdate(
    { $and: [{ _id: id, status: s.status }, companyScope(user)] },
    { $set: set },
    { returnDocument: 'after' },
  ).lean();
  if (!row) throw new HttpError(409, 'The session changed meanwhile', 'SESSION_CONFLICT');
  audit('engagement.session.update', { actorId: user.id, sessionId: id });
  return (await toViews(user, [row]))[0];
}

export async function deleteSession(user: Principal, id: string) {
  const { session } = await sessionFor(user, id, 'owner');
  const responses = await EngagementResponse.countDocuments({ sessionId: session._id });
  if (session.status !== 'draft' || responses > 0) throw new HttpError(409, 'Only an unused draft session can be deleted: archive it instead', 'SESSION_NOT_DELETABLE');
  const res = await EngagementSession.deleteOne({ _id: session._id, status: 'draft' });
  if (res.deletedCount === 0) throw new HttpError(409, 'Only an unused draft session can be deleted', 'SESSION_NOT_DELETABLE');
  await EngagementAccess.deleteMany({ sessionId: session._id });
  audit('engagement.session.delete', { actorId: user.id, sessionId: id });
}

/** Same pinned survey version and offer, new dates (default: a week later), new link, same assigned promoter. */
export async function duplicateSession(user: Principal, id: string, b: { startsAt?: Date; endsAt?: Date }) {
  const { session: s } = await sessionFor(user, id, 'owner');
  const shift = 7 * DAY;
  const startsAt = b.startsAt ?? new Date(s.startsAt.getTime() + shift);
  const endsAt = b.endsAt ?? new Date(s.endsAt.getTime() + shift);
  const { space, survey } = await validateRefs(user, { campaignId: String(s.campaignId), campaignSpaceId: String(s.campaignSpaceId), surveyId: String(s.surveyId), incentiveId: s.incentiveId ? String(s.incentiveId) : null, startsAt, endsAt });
  const doc = await EngagementSession.create({
    companyId: s.companyId,
    createdBy: oid(user.id),
    campaignId: s.campaignId,
    name: `${s.name} (copie)`.slice(0, 100),
    campaignSpaceId: s.campaignSpaceId,
    experiment: s.experiment ?? null,
    stand: space.stand,
    promoterId: s.promoterId,
    surveyId: survey._id,
    surveySeriesId: survey.seriesId,
    surveyVersion: survey.version,
    incentiveId: s.incentiveId ?? null,
    startsAt,
    endsAt,
    target: s.target,
    status: 'draft',
  });
  await grantPromoter(doc, s.promoterId, user.id);
  audit('engagement.session.duplicate', { actorId: user.id, sessionId: String(doc._id), from: id });
  return (await toViews(user, [doc.toObject()]))[0];
}

/** Revokes every printed QR of the session at once. */
export async function rotateLink(user: Principal, id: string) {
  const { session } = await sessionFor(user, id, 'owner');
  if (session.status === 'archived') throw new HttpError(409, 'The session is archived', 'SESSION_ARCHIVED');
  const row = await EngagementSession.findOneAndUpdate({ _id: session._id, companyId: session.companyId }, { $inc: { linkVersion: 1 } }, { returnDocument: 'after' }).lean();
  audit('engagement.session.rotate', { actorId: user.id, sessionId: id });
  return { participationPath: `/participer/${participationToken(id, row!.linkVersion)}` };
}

export const SESSION_ACTION_RULES = {
  schedule: { from: ['draft'], to: 'scheduled', ownerOnly: true },
  unschedule: { from: ['scheduled'], to: 'draft', ownerOnly: true },
  open: { from: ['scheduled'], to: 'live', ownerOnly: false },
  pause: { from: ['live'], to: 'paused', ownerOnly: false },
  resume: { from: ['paused'], to: 'live', ownerOnly: false },
  close: { from: ['live', 'paused', 'scheduled'], to: 'closed', ownerOnly: false },
  archive: { from: ['closed'], to: 'archived', ownerOnly: true },
} as const satisfies Record<string, { from: readonly SessionStatus[]; to: SessionStatus; ownerOnly: boolean }>;
export type SessionAction = keyof typeof SESSION_ACTION_RULES;

/**
 * State machine of a session. Closing participation does NOT touch coupons: a coupon already issued stays redeemable
 * until its own expiry (late redemptions are the normal case: customers walk to the till after the session).
 * Opening and resuming need the dates to allow it; everything is one conditional update, so racing clicks resolve to one.
 */
export async function changeSessionStatus(user: Principal, id: string, action: SessionAction, now = new Date()) {
  const rule = SESSION_ACTION_RULES[action];
  const { session: s } = await sessionFor(user, id, rule.ownerOnly ? 'owner' : 'operate');
  if (!(rule.from as readonly string[]).includes(s.status)) throw new HttpError(409, `Cannot ${action} a session that is ${s.status}`, 'SESSION_TRANSITION');

  const set: Record<string, unknown> = { status: rule.to };
  if (action === 'schedule') {
    await validateRefs(user, { campaignId: String(s.campaignId), campaignSpaceId: String(s.campaignSpaceId), surveyId: String(s.surveyId), incentiveId: s.incentiveId ? String(s.incentiveId) : null, startsAt: s.startsAt, endsAt: s.endsAt });
    if (s.endsAt <= now) throw new HttpError(409, 'The session period is already over', 'SESSION_ENDED');
    if (s.experiment) {
      await buildExperiment(user, { campaignId: String(s.campaignId), surveyId: String(s.surveyId), incentiveId: s.incentiveId ? String(s.incentiveId) : null }, { name: s.experiment.name, labelA: s.experiment.labelA, labelB: s.experiment.labelB, surveyId: String(s.experiment.surveyId), incentiveId: s.experiment.incentiveId ? String(s.experiment.incentiveId) : null });
    }
  }
  if (action === 'open' || action === 'resume') {
    if (now < s.startsAt) throw new HttpError(409, 'The session has not started yet', 'SESSION_NOT_STARTED');
    if (now > s.endsAt) throw new HttpError(409, 'The session period is over: close it', 'SESSION_ENDED');
    const survey = await EngagementSurvey.findById(s.surveyId).select('status').lean();
    if (survey?.status !== 'published') throw new HttpError(409, 'The pinned survey version is no longer published', 'SURVEY_NOT_PUBLISHED');
    if (s.experiment && (await EngagementSurvey.findById(s.experiment.surveyId).select('status').lean())?.status !== 'published') throw new HttpError(409, 'The variant B survey version is no longer published', 'SURVEY_NOT_PUBLISHED');
    if (action === 'open') set.openedAt = now;
  }
  if (action === 'close') set.closedAt = now;

  const row = await EngagementSession.findOneAndUpdate(
    { _id: s._id, companyId: s.companyId, status: { $in: [...rule.from] } },
    { $set: set },
    { returnDocument: 'after' },
  ).lean();
  if (!row) throw new HttpError(409, 'The session changed meanwhile', 'SESSION_CONFLICT');
  audit('engagement.session.status', { actorId: user.id, sessionId: id, action, status: rule.to });
  return isBrand(user) ? { owner: (await toViews(user, [row]))[0] } : { briefing: (await toBriefings([{ session: row, permissions: ['operate'] }]))[0] };
}

export { grantedSessionIds };
