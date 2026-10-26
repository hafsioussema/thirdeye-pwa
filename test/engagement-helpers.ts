/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from 'mongoose';
import { expect } from 'vitest';
import * as login from '@/app/api/auth/login/route';
import * as surveysR from '@/app/api/engagement/surveys/route';
import * as surveyPublishR from '@/app/api/engagement/surveys/[id]/publish/route';
import * as incentivesR from '@/app/api/engagement/incentives/route';
import * as incentiveStatusR from '@/app/api/engagement/incentives/[id]/status/route';
import * as sessionsR from '@/app/api/engagement/sessions/route';
import * as sessionStatusR from '@/app/api/engagement/sessions/[id]/status/route';
import * as publicR from '@/app/api/engagement/public/participation/[token]/route';
import * as submitR from '@/app/api/engagement/public/participation/[token]/responses/route';
import * as previewR from '@/app/api/engagement/redemptions/preview/route';
import * as redeemR from '@/app/api/engagement/redemptions/route';
import { Role } from '@/lib/auth/roles';
import { participationToken } from '@/lib/engagement/tokens';
import { Campaign } from '@/models/Campaign';
import { CampaignSpace } from '@/models/CampaignSpace';
import { EngagementAccess } from '@/models/EngagementAccess';
import { EngagementAiRun } from '@/models/EngagementAiRun';
import { EngagementCoupon } from '@/models/EngagementCoupon';
import { EngagementImage } from '@/models/EngagementImage';
import { EngagementIncentive } from '@/models/EngagementIncentive';
import { EngagementProposal } from '@/models/EngagementProposal';
import { EngagementResponse } from '@/models/EngagementResponse';
import { EngagementSession } from '@/models/EngagementSession';
import { EngagementSurvey } from '@/models/EngagementSurvey';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

export const MODELS: mongoose.Model<any>[] = [User, Session, RateLimit, Campaign, CampaignSpace, EngagementSurvey, EngagementIncentive, EngagementSession, EngagementAccess, EngagementResponse, EngagementCoupon, EngagementAiRun, EngagementProposal, EngagementImage];
export const initModels = () => Promise.all(MODELS.map((m) => m.init()));
export const wipe = () => Promise.all(MODELS.map((m) => m.deleteMany({})));


export async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login.POST, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}
export const anon = () => new Client();
export const uuid = () => crypto.randomUUID();
export const hex = () => String(new mongoose.Types.ObjectId());

export const QUESTIONS = [
  { id: 'overall', type: 'rating', prompt: 'Votre note ?', required: true, metric: 'overall_rating' },
  { id: 'why_low', type: 'single', prompt: 'Pourquoi ?', options: [{ id: 'price', label: 'Prix' }, { id: 'taste', label: 'Goût' }], showIf: { questionId: 'overall', op: 'lte', value: 3 } },
  { id: 'comment', type: 'text', prompt: 'Un commentaire ?', maxLength: 200 },
];

const day = (n: number) => new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z').getTime() + n * 86_400_000;
export const dayStr = (n: number) => new Date(day(n)).toISOString().slice(0, 10);

/** Everything a session needs, for one brand: a campaign with an accepted stand, a published survey, an active offer. */
export async function brandWorld(tag = 'a', over: { maxQuantity?: number } = {}) {
  const user = await makeUser(Role.COMPANY, { email: `brand-${tag}@test.dev` });
  const hyper = await makeUser(Role.HYPERMARKET, { email: `hyper-${tag}@test.dev` });
  const c = await loginAs(user.email);
  const campaign = await Campaign.create({ companyId: user._id, createdBy: user._id, name: `Camp ${tag}`, client: 'Délice', type: 'degustation', budget: 1000, startsAt: new Date(day(-3)), endsAt: new Date(day(30)), launchedAt: new Date() });
  const space = await CampaignSpace.create({
    campaignId: campaign._id,
    companyId: user._id,
    bookingId: hex(),
    stand: { id: hex(), name: 'Tête de gondole', storeName: `Carrefour ${tag}`, city: 'Tunis', hypermarketId: String(hyper._id) },
    from: new Date(day(-2)),
    to: new Date(day(20)),
    status: 'accepted',
  });
  const survey = (await c.call(surveysR.POST, 'POST', '/api/engagement/surveys', { body: { title: 'Satisfaction yaourt', locale: 'fr', questions: QUESTIONS, campaignId: String(campaign._id) } })).body;
  expect((await c.call(surveyPublishR.POST, 'POST', '', { params: { id: survey.id } })).status).toBe(200);
  const offer = (await c.call(incentivesR.POST, 'POST', '/api/engagement/incentives', { body: { campaignId: String(campaign._id), title: '1 TND de réduction', productLabel: 'Yaourt nature', discount: 1, validFrom: dayStr(-1), validTo: dayStr(10), maxQuantity: over.maxQuantity ?? 200, redemptionInstructions: 'Présentez le code en caisse' } })).body;
  expect((await c.call(incentiveStatusR.POST, 'POST', '', { params: { id: offer.id }, body: { action: 'activate' } })).status).toBe(200);
  const promoter = await makeUser(Role.SALES_PROMOTER, { email: `promo-${tag}@test.dev` });
  return { user, hyper, c, campaign, space, survey, offer, promoter };
}
export type World = Awaited<ReturnType<typeof brandWorld>>;

export function sessionBody(w: World, over: Record<string, unknown> = {}) {
  return {
    name: 'Séance Carrefour',
    campaignId: String(w.campaign._id),
    campaignSpaceId: String(w.space._id),
    surveyId: w.survey.id,
    incentiveId: w.offer.id,
    promoterEmail: w.promoter.email,
    startsAt: new Date(Date.now() - 3_600_000).toISOString(),
    endsAt: new Date(Date.now() + 5 * 3_600_000).toISOString(),
    target: 50,
    ...over,
  };
}

/** A LIVE session (created, scheduled, opened). */
export async function liveSession(w: World, over: Record<string, unknown> = {}) {
  const s = (await w.c.call(sessionsR.POST, 'POST', '/api/engagement/sessions', { body: sessionBody(w, over) })).body;
  expect(s.id, JSON.stringify(s)).toBeTruthy();
  for (const action of ['schedule', 'open']) {
    const r = await w.c.call(sessionStatusR.POST, 'POST', '', { params: { id: s.id }, body: { action } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  }
  return s as { id: string };
}
export const tokenOf = (id: string, version = 0) => participationToken(id, version);

export const info = (token: string) => anon().call(publicR.GET, 'GET', `/api/engagement/public/participation/${token}`, { params: { token } });
export const submit = (token: string, answers: Record<string, unknown>, key = uuid()) =>
  anon().call(submitR.POST, 'POST', `/api/engagement/public/participation/${token}/responses`, { params: { token }, body: { submissionKey: key, answers } });
export const preview = (c: Client, code: string) => c.call(previewR.POST, 'POST', '/api/engagement/redemptions/preview', { body: { code } });
export const redeem = (c: Client, code: string, idempotencyKey = uuid()) => c.call(redeemR.POST, 'POST', '/api/engagement/redemptions', { body: { code, idempotencyKey } });
