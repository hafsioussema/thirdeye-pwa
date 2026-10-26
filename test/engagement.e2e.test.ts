import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as accessR from '@/app/api/engagement/sessions/[id]/access/route';
import * as accessIdR from '@/app/api/engagement/sessions/[id]/access/[grantId]/route';
import * as analyticsR from '@/app/api/engagement/analytics/route';
import * as exportR from '@/app/api/engagement/analytics/export/route';
import * as couponPublicR from '@/app/api/engagement/public/coupons/[code]/route';
import * as duplicateSessionR from '@/app/api/engagement/sessions/[id]/duplicate/route';
import * as incentiveR from '@/app/api/engagement/incentives/[id]/route';
import * as incentivesR from '@/app/api/engagement/incentives/route';
import * as incentiveStatusR from '@/app/api/engagement/incentives/[id]/status/route';
import * as linkR from '@/app/api/engagement/sessions/[id]/link/route';
import * as lookupsR from '@/app/api/engagement/lookups/route';
import * as responsesR from '@/app/api/engagement/sessions/[id]/responses/route';
import * as sessionR from '@/app/api/engagement/sessions/[id]/route';
import * as sessionStatusR from '@/app/api/engagement/sessions/[id]/status/route';
import * as sessionsR from '@/app/api/engagement/sessions/route';
import * as surveyR from '@/app/api/engagement/surveys/[id]/route';
import * as surveyArchiveR from '@/app/api/engagement/surveys/[id]/archive/route';
import * as surveyDuplicateR from '@/app/api/engagement/surveys/[id]/duplicate/route';
import * as surveyPublishR from '@/app/api/engagement/surveys/[id]/publish/route';
import * as surveyReviseR from '@/app/api/engagement/surveys/[id]/revise/route';
import * as surveysR from '@/app/api/engagement/surveys/route';
import { Role } from '@/lib/auth/roles';
import { recoverPending } from '@/lib/engagement/participation';
import { couponCode, formatCode } from '@/lib/engagement/tokens';
import { connectDb } from '@/lib/db';
import { EngagementCoupon } from '@/models/EngagementCoupon';
import { EngagementResponse } from '@/models/EngagementResponse';
import { EngagementIncentive } from '@/models/EngagementIncentive';
import { EngagementSession } from '@/models/EngagementSession';
import { Client, makeUser } from './helpers';
import { anon, brandWorld, dayStr, hex, info, initModels, liveSession, loginAs, preview, QUESTIONS, redeem, sessionBody, submit, tokenOf, uuid, wipe, type World } from './engagement-helpers';

delete process.env.GROQ_API_KEY;
beforeAll(async () => {
  await connectDb();
  await initModels();
});
afterAll(() => mongoose.disconnect());
beforeEach(wipe);

const codeOf = async (couponId: unknown) => formatCode(couponCode(String(couponId)));
const good = { overall: 5, comment: 'Délicieux' };

describe('engagement: roles', () => {
  it('brand routes accept the brand only; applicants and temp-password users are blocked', async () => {
    const id = hex();
    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.HR_MANAGER, Role.PROJECT_MANAGER, Role.SALES_PROMOTER]) {
      const c = await loginAs((await makeUser(role, { hired: true })).email);
      expect((await c.call(surveysR.GET, 'GET', '/api/engagement/surveys')).status, role).toBe(403);
      expect((await c.call(incentivesR.GET, 'GET', '/api/engagement/incentives')).status, role).toBe(403);
      expect((await c.call(sessionR.PATCH, 'PATCH', '', { params: { id }, body: { name: 'xx' } })).status, role).toBe(403);
      expect((await c.call(analyticsR.GET, 'GET', '/api/engagement/analytics')).status, role).toBe(403);
    }
    const applicant = await loginAs((await makeUser(Role.PROJECT_MANAGER, { email: 'applicant@test.dev' })).email);
    expect((await applicant.call(sessionsR.GET, 'GET', '/api/engagement/sessions')).status).toBe(403);
    const temp = await loginAs((await makeUser(Role.COMPANY, { email: 'temp@test.dev', mustChangePassword: true })).email);
    expect((await temp.call(surveysR.GET, 'GET', '/api/engagement/surveys')).status).toBe(403);
    expect((await anon().call(surveysR.GET, 'GET', '/api/engagement/surveys')).status).toBe(401);
  });
});

describe('engagement: surveys', () => {
  it('drafts are editable, published versions are immutable, revising makes the next draft', async () => {
    const w = await brandWorld();
    const draft = (await w.c.call(surveysR.POST, 'POST', '/api/engagement/surveys', { body: { title: 'Brouillon', questions: QUESTIONS } })).body;
    expect(draft).toMatchObject({ version: 1, status: 'draft' });
    const edited = await w.c.call(surveyR.PATCH, 'PATCH', '', { params: { id: draft.id }, body: { title: 'Brouillon 2' } });
    expect(edited.body.title).toBe('Brouillon 2');

    expect((await w.c.call(surveyPublishR.POST, 'POST', '', { params: { id: draft.id } })).body.status).toBe('published');
    const refused = await w.c.call(surveyR.PATCH, 'PATCH', '', { params: { id: draft.id }, body: { title: 'Hack' } });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('SURVEY_IMMUTABLE');
    expect((await w.c.call(surveyR.DELETE, 'DELETE', '', { params: { id: draft.id } })).status).toBe(409);

    const [a, b] = await Promise.all([1, 2].map(() => w.c.call(surveyReviseR.POST, 'POST', '', { params: { id: draft.id } })));
    expect(a.body.id).toBe(b.body.id); // two racing revisions end with one draft
    expect(a.body).toMatchObject({ version: 2, status: 'draft', seriesId: draft.seriesId });
    expect((await w.c.call(surveyR.PATCH, 'PATCH', '', { params: { id: a.body.id }, body: { title: 'v2' } })).status).toBe(200);
    expect((await w.c.call(surveyR.DELETE, 'DELETE', '', { params: { id: a.body.id } })).status).toBe(204);
    expect((await w.c.call(surveyR.GET, 'GET', '', { params: { id: draft.id } })).body.title).toBe('Brouillon 2'); // v1 untouched
  });

  it('refuses to publish an invalid structure and lists the problems', async () => {
    const w = await brandWorld();
    const bad = [{ id: 'first', type: 'text', prompt: 'x', showIf: { questionId: 'later', op: 'eq', value: 'aa' } }, { id: 'later', type: 'single', prompt: 'y', options: [{ id: 'aa', label: 'A' }, { id: 'bb', label: 'B' }] }];
    const made = await w.c.call(surveysR.POST, 'POST', '/api/engagement/surveys', { body: { title: 'Cycle', questions: bad } });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const s = made.body;
    const r = await w.c.call(surveyPublishR.POST, 'POST', '', { params: { id: s.id } });
    expect(r.status).toBe(422);
    expect(r.body.code).toBe('SURVEY_INVALID');
    expect((await w.c.call(surveysR.POST, 'POST', '/api/engagement/surveys', { body: { title: 'Unknown', questions: [], extra: 1 } })).status).toBe(400);
  });

  it('duplicates, archives (unless used) and isolates brands', async () => {
    const w = await brandWorld('a');
    const other = await brandWorld('b');
    const dup = await w.c.call(surveyDuplicateR.POST, 'POST', '', { params: { id: w.survey.id } });
    expect(dup.body).toMatchObject({ version: 1, status: 'draft' });
    expect(dup.body.seriesId).not.toBe(w.survey.seriesId);

    await liveSession(w);
    const inUse = await w.c.call(surveyArchiveR.POST, 'POST', '', { params: { id: w.survey.id } });
    expect(inUse.body.code).toBe('SURVEY_IN_USE');

    for (const call of [
      () => other.c.call(surveyR.GET, 'GET', '', { params: { id: w.survey.id } }),
      () => other.c.call(surveyR.PATCH, 'PATCH', '', { params: { id: dup.body.id }, body: { title: 'xx' } }),
      () => other.c.call(surveyPublishR.POST, 'POST', '', { params: { id: dup.body.id } }),
      () => other.c.call(surveyReviseR.POST, 'POST', '', { params: { id: w.survey.id } }),
      () => other.c.call(surveyR.DELETE, 'DELETE', '', { params: { id: dup.body.id } }),
    ]) expect((await call()).status).toBe(404);
    expect((await other.c.call(surveysR.GET, 'GET', '/api/engagement/surveys')).body).toHaveLength(1);
    // a survey cannot point at another brand's campaign
    expect((await other.c.call(surveysR.POST, 'POST', '/api/engagement/surveys', { body: { title: 'Vol', campaignId: String(w.campaign._id) } })).status).toBe(404);
  });
});

describe('engagement: incentive offers', () => {
  it('validates, edits drafts, locks value once coupons exist, never lowers quantity under issued', async () => {
    const w = await brandWorld('a', { maxQuantity: 5 });
    const bad = await w.c.call(incentivesR.POST, 'POST', '/api/engagement/incentives', { body: { campaignId: String(w.campaign._id), title: 'Bad', discount: 0.0001, validFrom: dayStr(0), validTo: dayStr(1), maxQuantity: 5 } });
    expect(bad.status).toBe(400);
    const backwards = await w.c.call(incentivesR.POST, 'POST', '/api/engagement/incentives', { body: { campaignId: String(w.campaign._id), title: 'Bad', discount: 1, validFrom: dayStr(3), validTo: dayStr(1), maxQuantity: 5 } });
    expect(backwards.status).toBe(400);

    const s = await liveSession(w);
    const token = tokenOf(s.id);
    const first = await submit(token, good);
    expect(first.body.coupon.discount).toBe(1);

    const price = await w.c.call(incentiveR.PATCH, 'PATCH', '', { params: { id: w.offer.id }, body: { discount: 5 } });
    expect(price.body.code).toBe('INCENTIVE_LOCKED');
    const qty = await w.c.call(incentiveR.PATCH, 'PATCH', '', { params: { id: w.offer.id }, body: { maxQuantity: 0 } });
    expect(qty.status).toBe(400);
    const text = await w.c.call(incentiveR.PATCH, 'PATCH', '', { params: { id: w.offer.id }, body: { redemptionInstructions: 'Nouveau texte' } });
    expect(text.status).toBe(200);
    expect(text.body.termsRevision).toBe(2);
    // the issued coupon still shows the terms it was issued with
    const view = await anon().call(couponPublicR.GET, 'GET', '', { params: { code: first.body.coupon.code } });
    expect(view.body).toMatchObject({ discount: 1, redemptionInstructions: 'Présentez le code en caisse', status: 'valid' });
    expect((await w.c.call(incentiveR.DELETE, 'DELETE', '', { params: { id: w.offer.id } })).status).toBe(409);
  });

  it('lifecycle: suspend, reactivate, archive, and draft-only delete', async () => {
    const w = await brandWorld();
    const act = (action: string, id = w.offer.id) => w.c.call(incentiveStatusR.POST, 'POST', '', { params: { id }, body: { action } });
    expect((await act('suspend')).body.status).toBe('suspended');
    expect((await act('suspend')).status).toBe(409);
    expect((await act('activate')).body.status).toBe('active');
    expect((await act('archive')).body.status).toBe('archived');
    expect((await act('activate')).status).toBe(409);
    expect((await w.c.call(incentiveR.PATCH, 'PATCH', '', { params: { id: w.offer.id }, body: { title: 'xx' } })).body.code).toBe('INCENTIVE_ARCHIVED');
    const draft = (await w.c.call(incentivesR.POST, 'POST', '/api/engagement/incentives', { body: { campaignId: String(w.campaign._id), title: 'Brouillon', discount: 2, validFrom: dayStr(0), validTo: dayStr(2), maxQuantity: 3 } })).body;
    expect((await w.c.call(incentiveR.DELETE, 'DELETE', '', { params: { id: draft.id } })).status).toBe(204);
    const other = await brandWorld('b');
    expect((await other.c.call(incentiveR.GET, 'GET', '', { params: { id: w.offer.id } })).status).toBe(404);
    expect((await other.c.call(incentiveStatusR.POST, 'POST', '', { params: { id: w.offer.id }, body: { action: 'suspend' } })).status).toBe(404);
    expect((await other.c.call(incentivesR.POST, 'POST', '/api/engagement/incentives', { body: { campaignId: String(w.campaign._id), title: 'Vol', discount: 1, validFrom: dayStr(0), validTo: dayStr(1), maxQuantity: 1 } })).status).toBe(404);
  });
});

describe('engagement: sessions', () => {
  const create = (w: World, over: Record<string, unknown> = {}) => w.c.call(sessionsR.POST, 'POST', '/api/engagement/sessions', { body: sessionBody(w, over) });

  it('creates a draft anchored on the accepted booked stand, with the pinned version and an assigned promoter', async () => {
    const w = await brandWorld();
    const r = await create(w);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ status: 'draft', stand: { storeName: 'Carrefour a' }, promoter: { email: w.promoter.email }, survey: { version: 1 } });
    const lookups = await w.c.call(lookupsR.GET, 'GET', `/api/engagement/lookups?campaignId=${w.campaign._id}`);
    expect(lookups.body.stands).toHaveLength(1);
  });

  it('rejects foreign or inconsistent references', async () => {
    const w = await brandWorld('a');
    const o = await brandWorld('b');
    const draftSurvey = (await w.c.call(surveysR.POST, 'POST', '/api/engagement/surveys', { body: { title: 'brouillon', questions: QUESTIONS } })).body;
    const otherCampaignOffer = (await w.c.call(incentivesR.POST, 'POST', '/api/engagement/incentives', { body: { campaignId: String(w.campaign._id), title: 'Autre', discount: 1, validFrom: dayStr(0), validTo: dayStr(1), maxQuantity: 5 } })).body;
    await w.c.call(incentiveStatusR.POST, 'POST', '', { params: { id: otherCampaignOffer.id }, body: { action: 'archive' } });
    const status = async (over: Record<string, unknown>) => (await create(w, over)).status;
    expect(await status({ campaignId: String(o.campaign._id) })).toBe(404);
    expect(await status({ campaignSpaceId: String(o.space._id) })).toBe(404);
    expect(await status({ surveyId: o.survey.id })).toBe(404);
    expect(await status({ incentiveId: o.offer.id })).toBe(404);
    expect(await status({ surveyId: draftSurvey.id })).toBe(409); // not published
    expect(await status({ incentiveId: otherCampaignOffer.id })).toBe(409); // archived
    expect(await status({ promoterEmail: 'nobody@test.dev' })).toBe(404);
    expect(await status({ promoterEmail: o.hyper.email })).toBe(404); // not a promoter
    expect(await status({ promoterEmail: (await makeUser(Role.SALES_PROMOTER, { email: 'off@test.dev' })).email.toUpperCase() })).toBe(201); // e-mails are case-insensitive
    const unbooked = await o.c.call(sessionsR.POST, 'POST', '/api/engagement/sessions', { body: { ...sessionBody(o), campaignSpaceId: String(w.space._id) } });
    expect(unbooked.status).toBe(404);
    // a stand booking that is not accepted yet
    await mongoose.model('CampaignSpace').updateOne({ _id: w.space._id }, { $set: { status: 'pending' } });
    expect((await create(w)).body.code).toBe('STAND_NOT_ACCEPTED');
  });

  it('validates dates against the booking and the maximum duration', async () => {
    const w = await brandWorld();
    const at = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
    expect((await create(w, { startsAt: at(5), endsAt: at(2) })).status).toBe(400);
    expect((await create(w, { startsAt: at(-24 * 40), endsAt: at(-24 * 39) })).body.code).toBe('SESSION_OUTSIDE_BOOKING');
    expect((await create(w, { startsAt: at(1), endsAt: at(24 * 200) })).status).toBe(400);
  });

  it('follows the state machine and its time boundaries', async () => {
    const w = await brandWorld();
    const s = (await create(w)).body;
    const act = (action: string, c: Client = w.c, id = s.id) => c.call(sessionStatusR.POST, 'POST', '', { params: { id }, body: { action } });
    expect((await act('open')).body.code).toBe('SESSION_TRANSITION'); // draft cannot open
    expect((await act('schedule')).body.owner.status).toBe('scheduled');
    expect((await act('unschedule')).body.owner.status).toBe('draft');
    await act('schedule');
    const opened = (await act('open')).body.owner;
    expect(opened).toMatchObject({ status: 'live', accepting: true });
    expect(opened.openedAt).toBeTruthy();
    expect((await act('pause')).body.owner.accepting).toBe(false);
    expect((await act('resume')).body.owner.status).toBe('live');
    expect((await act('archive')).status).toBe(409); // must be closed first
    expect((await act('close')).body.owner.closedAt).toBeTruthy();
    expect((await act('resume')).status).toBe(409);
    expect((await act('archive')).body.owner.status).toBe('archived');

    // not started / over
    const future = (await create(w, { startsAt: new Date(Date.now() + 2 * 3_600_000).toISOString(), endsAt: new Date(Date.now() + 4 * 3_600_000).toISOString() })).body;
    await act('schedule', w.c, future.id);
    expect((await act('open', w.c, future.id)).body.code).toBe('SESSION_NOT_STARTED');
    const over = (await create(w, { name: 'Terminée', startsAt: new Date(Date.now() - 4 * 3_600_000).toISOString(), endsAt: new Date(Date.now() - 3_600_000).toISOString() })).body;
    expect((await act('schedule', w.c, over.id)).body.code).toBe('SESSION_ENDED');
  });

  it('edits drafts fully, live sessions lightly, and deletes only unused drafts; duplicates; isolates brands', async () => {
    const w = await brandWorld();
    const s = (await create(w)).body;
    expect((await w.c.call(sessionR.PATCH, 'PATCH', '', { params: { id: s.id }, body: { name: 'Renommée', target: 80 } })).body).toMatchObject({ name: 'Renommée', target: 80 });
    expect((await w.c.call(sessionR.PATCH, 'PATCH', '', { params: { id: s.id }, body: { incentiveId: w.offer.id, endsAt: new Date(Date.now() + 6 * 3_600_000).toISOString() } })).status).toBe(200);
    const dup = await w.c.call(duplicateSessionR.POST, 'POST', '', { params: { id: s.id }, body: {} });
    expect(dup.status).toBe(201);
    expect(dup.body).toMatchObject({ status: 'draft', survey: { version: 1 }, promoter: { email: w.promoter.email } });
    expect((await w.c.call(sessionR.DELETE, 'DELETE', '', { params: { id: dup.body.id } })).status).toBe(204);

    const live = await liveSession(w, { name: 'En cours' });
    expect((await w.c.call(sessionR.PATCH, 'PATCH', '', { params: { id: live.id }, body: { target: 10 } })).status).toBe(200);
    expect((await w.c.call(sessionR.PATCH, 'PATCH', '', { params: { id: live.id }, body: { startsAt: new Date().toISOString() } })).body.code).toBe('SESSION_LOCKED');
    expect((await w.c.call(sessionR.DELETE, 'DELETE', '', { params: { id: live.id } })).status).toBe(409);

    const o = await brandWorld('b');
    for (const r of [await o.c.call(sessionR.GET, 'GET', '', { params: { id: s.id } }), await o.c.call(sessionStatusR.POST, 'POST', '', { params: { id: s.id }, body: { action: 'schedule' } }), await o.c.call(duplicateSessionR.POST, 'POST', '', { params: { id: s.id }, body: {} }), await o.c.call(linkR.POST, 'POST', '', { params: { id: s.id } })]) expect(r.status).toBe(404);
    expect((await o.c.call(sessionsR.GET, 'GET', '/api/engagement/sessions')).body.items).toEqual([]);
  });
});

describe('engagement: access grants', () => {
  it('a promoter sees only granted sessions, as a briefing without analytics or customer data', async () => {
    const w = await brandWorld();
    const mine = await liveSession(w, { name: 'Ma séance' });
    const other = (await w.c.call(sessionsR.POST, 'POST', '/api/engagement/sessions', { body: sessionBody(w, { name: 'Autre séance', promoterEmail: (await makeUser(Role.SALES_PROMOTER, { email: 'p2@test.dev' })).email }) })).body;
    await submit(tokenOf(mine.id), { overall: 4, comment: 'Secret client' });

    const p = await loginAs(w.promoter.email);
    const list = (await p.call(sessionsR.GET, 'GET', '/api/engagement/sessions')).body;
    expect(list.scope).toBe('granted');
    expect(list.items.map((x: { name: string }) => x.name)).toEqual(['Ma séance']);
    const detail = (await p.call(sessionR.GET, 'GET', '', { params: { id: mine.id } })).body;
    expect(detail.briefing.counters).toMatchObject({ responses: 1, couponsIssued: 1, couponsRedeemed: 0 });
    expect(detail.participationPath).toMatch(/^\/participer\//);
    const dump = JSON.stringify(detail);
    for (const forbidden of ['avgRating', 'rating', 'Secret client', 'companyId', 'campaignId', 'budget']) expect(dump).not.toContain(forbidden);
    expect((await p.call(sessionR.GET, 'GET', '', { params: { id: other.id } })).status).toBe(404);
    expect((await p.call(responsesR.GET, 'GET', `/api/engagement/sessions/${mine.id}/responses`, { params: { id: mine.id } })).status).toBe(403);
    expect((await p.call(analyticsR.GET, 'GET', '/api/engagement/analytics')).status).toBe(403);
    expect((await p.call(sessionR.PATCH, 'PATCH', '', { params: { id: mine.id }, body: { target: 1 } })).status).toBe(403);
    expect((await w.c.call(responsesR.GET, 'GET', `/api/engagement/sessions/${mine.id}/responses`, { params: { id: mine.id } })).body.items).toHaveLength(1);
  });

  it('operators can open, pause and close, but not schedule or archive', async () => {
    const w = await brandWorld();
    const s = (await w.c.call(sessionsR.POST, 'POST', '/api/engagement/sessions', { body: sessionBody(w) })).body;
    const p = await loginAs(w.promoter.email);
    const act = (action: string) => p.call(sessionStatusR.POST, 'POST', '', { params: { id: s.id }, body: { action } });
    expect((await act('schedule')).status).toBe(404);
    await w.c.call(sessionStatusR.POST, 'POST', '', { params: { id: s.id }, body: { action: 'schedule' } });
    expect((await act('open')).body.briefing.status).toBe('live');
    expect((await act('pause')).body.briefing.status).toBe('paused');
    expect((await act('close')).body.briefing.status).toBe('closed');
    expect((await act('archive')).status).toBe(404);
    expect((await p.call(linkR.POST, 'POST', '', { params: { id: s.id } })).status).toBe(403);
  });

  it('grants by e-mail with a uniform error, project managers explicitly, hypermarkets only for their own venue; revoke removes access', async () => {
    const w = await brandWorld('a');
    const s = await liveSession(w);
    const pm = await makeUser(Role.PROJECT_MANAGER, { email: 'pm@test.dev', hired: true });
    const applicant = await makeUser(Role.PROJECT_MANAGER, { email: 'pm-applicant@test.dev' });
    const stranger = await makeUser(Role.HYPERMARKET, { email: 'hyper-stranger@test.dev' });
    const grant = (email: string, permissions: string[]) => w.c.call(accessR.POST, 'POST', '', { params: { id: s.id }, body: { email, permissions } });

    const pmClient = await loginAs(pm.email);
    expect((await pmClient.call(sessionsR.GET, 'GET', '/api/engagement/sessions')).body.items).toEqual([]); // role alone opens nothing
    expect((await pmClient.call(sessionR.GET, 'GET', '', { params: { id: s.id } })).status).toBe(404);

    const missing = await grant('ghost@test.dev', ['redeem']);
    const ineligible = await grant(applicant.email, ['redeem']);
    expect([missing.status, ineligible.status]).toEqual([404, 404]);
    expect(missing.body).toEqual(ineligible.body);
    expect((await grant(stranger.email, ['redeem'])).status).toBe(404); // another venue
    expect((await grant(w.hyper.email, ['operate'])).status).toBe(404); // a venue never operates
    expect((await grant(w.promoter.email, ['redeem', 'redeem'])).status).toBe(400);

    const g = await grant(pm.email, ['operate']);
    expect(g.status).toBe(201);
    expect((await pmClient.call(sessionR.GET, 'GET', '', { params: { id: s.id } })).body.briefing.permissions).toEqual(['operate']);
    expect((await grant(w.hyper.email, ['redeem'])).status).toBe(201);
    const hyperClient = await loginAs(w.hyper.email);
    expect((await hyperClient.call(sessionsR.GET, 'GET', '/api/engagement/sessions')).body.items).toHaveLength(1);
    expect((await hyperClient.call(sessionStatusR.POST, 'POST', '', { params: { id: s.id }, body: { action: 'pause' } })).status).toBe(403);

    expect((await w.c.call(accessR.GET, 'GET', '', { params: { id: s.id } })).body.map((x: { email: string }) => x.email)).toContain(pm.email);
    expect((await w.c.call(accessIdR.DELETE, 'DELETE', '', { params: { id: s.id, grantId: g.body.id } })).status).toBe(204);
    expect((await pmClient.call(sessionR.GET, 'GET', '', { params: { id: s.id } })).status).toBe(404);
    const promoterGrant = (await w.c.call(accessR.GET, 'GET', '', { params: { id: s.id } })).body.find((x: { userId: string }) => x.userId === String(w.promoter._id));
    expect((await w.c.call(accessIdR.DELETE, 'DELETE', '', { params: { id: s.id, grantId: promoterGrant.id } })).body.code).toBe('GRANT_PROMOTER');
    const o = await brandWorld('b');
    expect((await o.c.call(accessR.GET, 'GET', '', { params: { id: s.id } })).status).toBe(404);
    expect((await o.c.call(accessR.POST, 'POST', '', { params: { id: s.id }, body: { email: pm.email, permissions: ['operate'] } })).status).toBe(404);
  });
});

describe('engagement: public participation', () => {
  it('shows only participation content; stops when paused, closed, out of time or revoked', async () => {
    const w = await brandWorld();
    const s = await liveSession(w);
    const token = tokenOf(s.id);
    const open = await info(token);
    expect(open.body.state).toBe('open');
    expect(open.body.survey.questions.map((q: { id: string }) => q.id)).toEqual(['overall', 'why_low', 'comment']);
    expect(open.body.offer).toMatchObject({ discount: 1, available: true });
    const dump = JSON.stringify(open.body);
    for (const leak of ['companyId', 'campaignId', 'Délice', 'Carrefour', 'metric', String(w.user._id), 'promoter', 'target', 'Camp a']) expect(dump, leak).not.toContain(leak);

    const act = (action: string) => w.c.call(sessionStatusR.POST, 'POST', '', { params: { id: s.id }, body: { action } });
    await act('pause');
    expect((await info(token)).body).toEqual({ state: 'paused', survey: null, offer: null });
    expect((await submit(token, good)).body.code).toBe('PARTICIPATION_PAUSED');
    await act('resume');
    expect((await submit(token, good)).status).toBe(200);

    await EngagementSession.updateOne({ _id: s.id }, { $set: { endsAt: new Date(Date.now() - 1000) } });
    expect((await info(token)).body.state).toBe('ended');
    expect((await submit(token, good)).body.code).toBe('PARTICIPATION_ENDED');
    await EngagementSession.updateOne({ _id: s.id }, { $set: { endsAt: new Date(Date.now() + 3_600_000) } });

    await act('close');
    expect((await info(token)).body.state).toBe('closed');
    expect((await submit(token, good)).body.code).toBe('PARTICIPATION_CLOSED');
  });

  it('rotating the link kills the old token; forged and malformed tokens are plain 404s', async () => {
    const w = await brandWorld();
    const s = await liveSession(w);
    const old = tokenOf(s.id);
    const rotated = (await w.c.call(linkR.POST, 'POST', '', { params: { id: s.id } })).body.participationPath.split('/').pop();
    expect(rotated).not.toBe(old);
    expect((await info(old)).status).toBe(404);
    expect((await submit(old, good)).status).toBe(404);
    expect((await info(rotated)).status).toBe(200);
    expect((await info(`${s.id}.${'x'.repeat(32)}`)).status).toBe(404);
    expect((await info('not-a-token-at-all')).status).toBe(404);
    expect((await info(`${hex()}.${'x'.repeat(32)}`)).status).toBe(404);
    const link = await w.c.call(linkR.GET, 'GET', '', { params: { id: s.id } });
    expect(link.body.participationPath).toContain(rotated);
  });

  it('validates answers server-side against the pinned version', async () => {
    const w = await brandWorld();
    const token = tokenOf((await liveSession(w)).id);
    const code = async (answers: Record<string, unknown>) => (await submit(token, answers)).body.code;
    expect(await code({})).toBe('ANSWERS_INVALID'); // required rating missing
    expect(await code({ overall: 9 })).toBe('ANSWERS_INVALID');
    expect(await code({ overall: 5, why_low: 'price' })).toBe('ANSWERS_INVALID'); // hidden by the condition
    expect(await code({ overall: 2 })).toBeUndefined(); // why_low is optional
    expect(await code({ overall: 2, why_low: 'bogus' })).toBe('ANSWERS_INVALID');
    expect(await code({ overall: 5, extra: 1 })).toBe('ANSWERS_INVALID');
    expect((await submit(token, { overall: 5 }, 'not-a-uuid')).status).toBe(400);
    expect(await EngagementResponse.countDocuments()).toBe(1);
  });

  it('stores text as inert data and keeps the answered version after the survey is revised', async () => {
    const w = await brandWorld();
    const token = tokenOf((await liveSession(w)).id);
    const html = '<script>alert(1)</script> =HYPERLINK("http://evil")';
    expect((await submit(token, { overall: 4, comment: html })).status).toBe(200);
    const stored = await EngagementResponse.findOne().lean();
    expect(stored?.answers.find((a) => a.questionId === 'comment')?.t).toBe(html);
    expect(stored).toMatchObject({ surveyVersion: 1 });
    await w.c.call(surveyReviseR.POST, 'POST', '', { params: { id: w.survey.id } });
    expect((await EngagementResponse.findOne().lean())?.surveyVersion).toBe(1);
    expect((await w.c.call(responsesR.GET, 'GET', '', { params: { id: String(stored!.sessionId) } })).body.items[0].surveyVersion).toBe(1);
    const csv = await w.c.call(exportR.GET, 'GET', '/api/engagement/analytics/export?format=csv&kind=responses');
    await submit(token, { overall: 4, comment: '=HYPERLINK("http://evil")' });
    const csv2 = (await w.c.call(exportR.GET, 'GET', '/api/engagement/analytics/export?format=csv&kind=responses')).body as string;
    expect(csv2).toContain(`'=HYPERLINK`);
    expect(csv2).not.toMatch(/(^|,|")=HYPERLINK/m);
  });
});

describe('engagement: coupon issuance', () => {
  it('a retried submission returns the original result: one response, one coupon', async () => {
    const w = await brandWorld();
    const token = tokenOf((await liveSession(w)).id);
    const key = uuid();
    const [a, b, c] = await Promise.all([submit(token, good, key), submit(token, good, key), submit(token, good, key)]);
    expect(new Set([a, b, c].map((r) => r.body.coupon.code)).size).toBe(1);
    expect(await EngagementResponse.countDocuments()).toBe(1);
    expect(await EngagementCoupon.countDocuments()).toBe(1);
    // even after the session closed, the retry still gets its coupon back
    await EngagementSession.updateMany({}, { $set: { status: 'closed' } });
    expect((await submit(token, good, key)).body.coupon.code).toBe(a.body.coupon.code);
    // another page load is a new submission (retry protection is not participant uniqueness)
    await EngagementSession.updateMany({}, { $set: { status: 'live' } });
    expect((await submit(token, good)).body.coupon.code).not.toBe(a.body.coupon.code);
  });

  it('never issues more than the quantity under concurrency, and keeps the feedback of those left out', async () => {
    const w = await brandWorld('a', { maxQuantity: 3 });
    const token = tokenOf((await liveSession(w)).id);
    const results = await Promise.all(Array.from({ length: 12 }, () => submit(token, good)));
    expect(results.every((r) => r.status === 200)).toBe(true);
    const outcomes = results.map((r) => r.body.outcome);
    expect(outcomes.filter((o) => o === 'issued')).toHaveLength(3);
    expect(outcomes.filter((o) => o === 'none_exhausted')).toHaveLength(9);
    expect(await EngagementCoupon.countDocuments()).toBe(3);
    expect((await EngagementCoupon.find().lean()).map((c) => c.serial).sort()).toEqual([1, 2, 3]);
    expect(await EngagementResponse.countDocuments()).toBe(12);
    expect(results.find((r) => r.body.outcome === 'none_exhausted')?.body.coupon).toBeNull();
    expect((await info(token)).body.offer.available).toBe(false);
  });

  it('settles submissions interrupted before their coupon (crash recovery), exactly once', async () => {
    const w = await brandWorld();
    const s = await liveSession(w);
    const token = tokenOf(s.id);
    const stuck = async (withCoupon: boolean) => {
      const sess = (await EngagementSession.findById(s.id).lean())!;
      const [r] = await EngagementResponse.create([{ companyId: sess.companyId, sessionId: sess._id, campaignId: sess.campaignId, surveyId: sess.surveyId, surveySeriesId: sess.surveySeriesId, surveyVersion: 1, submissionKey: uuid(), answers: [{ questionId: 'overall', n: 5 }], rating: 5, couponOutcome: 'pending', submittedAt: new Date(), createdAt: new Date(Date.now() - 5 * 60_000) }], { timestamps: false });
      return { key: r.submissionKey, id: r._id };
    };
    const a = await stuck(false);
    // the customer retries with the same key: the coupon appears, once
    const retry = await Promise.all([submit(token, good, a.key), submit(token, good, a.key)]);
    expect(retry.map((r) => r.body.outcome)).toEqual(['issued', 'issued']);
    expect(await EngagementCoupon.countDocuments({ responseId: a.id })).toBe(1);

    const b = await stuck(true);
    expect(await recoverPending()).toBeGreaterThanOrEqual(1);
    expect((await EngagementResponse.findById(b.id).lean())?.couponOutcome).toBe('issued');
    expect(await EngagementCoupon.countDocuments({ responseId: b.id })).toBe(1);
    expect(await recoverPending()).toBe(0);
    // a pending submission whose coupon already exists is linked, never duplicated
    const c = await stuck(true);
    await EngagementCoupon.create({ companyId: w.user._id, campaignId: w.campaign._id, sessionId: s.id, responseId: c.id, incentiveId: w.offer.id, serial: 99, lookup: 'x'.repeat(43), terms: { title: 't', discount: 1, termsRevision: 1 }, issuedAt: new Date(), expiresAt: new Date(Date.now() + 1e6) });
    await recoverPending();
    expect((await EngagementResponse.findById(c.id).lean())?.couponOutcome).toBe('issued');
    expect(await EngagementCoupon.countDocuments({ responseId: c.id })).toBe(1);
  });

  it('records why no coupon was issued: no offer, suspended, expired', async () => {
    const w = await brandWorld();
    const none = await liveSession(w, { name: 'Sans offre', incentiveId: null });
    expect((await submit(tokenOf(none.id), good)).body).toMatchObject({ outcome: 'none_no_offer', coupon: null });
    expect((await info(tokenOf(none.id))).body.offer).toBeNull();
    const s = await liveSession(w, { name: 'Avec offre' });
    await w.c.call(incentiveStatusR.POST, 'POST', '', { params: { id: w.offer.id }, body: { action: 'suspend' } });
    expect((await submit(tokenOf(s.id), good)).body.outcome).toBe('none_unavailable');
    await w.c.call(incentiveStatusR.POST, 'POST', '', { params: { id: w.offer.id }, body: { action: 'activate' } });
    await EngagementIncentive.updateOne({ _id: w.offer.id }, { $set: { validTo: new Date(Date.now() - 3 * 86_400_000), validFrom: new Date(Date.now() - 9 * 86_400_000) } });
    expect((await submit(tokenOf(s.id), good)).body.outcome).toBe('none_unavailable');
  });

  it('the coupon page needs the unguessable code and never consumes the coupon', async () => {
    const w = await brandWorld();
    const token = tokenOf((await liveSession(w)).id);
    const { coupon } = (await submit(token, good)).body;
    expect(coupon.code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    const view = (code: string) => anon().call(couponPublicR.GET, 'GET', '', { params: { code } });
    expect((await view(coupon.code)).body.status).toBe('valid');
    expect((await view(coupon.code.toLowerCase().replace(/-/g, ''))).status).toBe(200);
    expect((await view(coupon.code)).body.status).toBe('valid'); // GET twice: still valid
    expect((await view('AAAA-AAAA-AAAA')).status).toBe(404);
    expect((await view('nonsense')).status).toBe(404);
    expect(Object.keys((await view(coupon.code)).body).sort()).toEqual(['code', 'discount', 'expiresAt', 'productLabel', 'redeemedAt', 'redemptionInstructions', 'status', 'title']);
    const stored = await EngagementCoupon.findOne().lean();
    expect(JSON.stringify(stored)).not.toContain(coupon.code.replace(/-/g, ''));
  });
});

describe('engagement: redemption', () => {
  async function issued() {
    const w = await brandWorld();
    const s = await liveSession(w);
    const { coupon } = (await submit(tokenOf(s.id), good)).body;
    return { w, s, code: coupon.code as string, promoter: await loginAs(w.promoter.email) };
  }

  it('previews without consuming, then redeems once on explicit confirmation', async () => {
    const { w, code, promoter } = await issued();
    const p = await preview(promoter, code);
    expect(p.body).toMatchObject({ canRedeem: true, blockedBy: null, coupon: { status: 'valid', discount: 1 } });
    expect((await preview(w.c, code)).body.canRedeem).toBe(true);
    expect((await EngagementCoupon.findOne().lean())?.status).toBe('issued');
    const r = await redeem(promoter, code);
    expect(r.body).toMatchObject({ redeemed: true, replay: false, coupon: { status: 'redeemed' } });
    const row = await EngagementCoupon.findOne().lean();
    expect(row).toMatchObject({ status: 'redeemed' });
    expect(String(row?.redeemedBy)).toBe(String(w.promoter._id));
    expect(row?.redeemedAt).toBeTruthy();
    expect((await preview(promoter, code)).body).toMatchObject({ canRedeem: false, blockedBy: 'ALREADY_REDEEMED' });
  });

  it('exactly one of many concurrent redemptions succeeds', async () => {
    const { code, promoter, w } = await issued();
    const brand = w.c;
    const results = await Promise.all([...Array.from({ length: 8 }, () => redeem(promoter, code)), ...Array.from({ length: 4 }, () => redeem(brand, code))]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409).every((r) => r.body.code === 'ALREADY_REDEEMED')).toBe(true);
  });

  it('a retry of the same confirmation answers the same; a different person is refused', async () => {
    const { code, promoter, w } = await issued();
    const key = uuid();
    expect((await redeem(promoter, code, key)).body.replay).toBe(false);
    const again = await redeem(promoter, code, key);
    expect(again.status).toBe(200);
    expect(again.body.replay).toBe(true);
    expect((await redeem(w.c, code, key)).body.code).toBe('ALREADY_REDEEMED');
    expect((await redeem(promoter, code)).body.code).toBe('ALREADY_REDEEMED');
    expect(await EngagementCoupon.countDocuments({ status: 'redeemed' })).toBe(1);
  });

  it('refuses expired coupons and suspended offers, but not coupons of a closed session or archived offer', async () => {
    const { code, promoter, w, s } = await issued();
    await w.c.call(incentiveStatusR.POST, 'POST', '', { params: { id: w.offer.id }, body: { action: 'suspend' } });
    expect((await preview(promoter, code)).body).toMatchObject({ canRedeem: false, blockedBy: 'OFFER_SUSPENDED' });
    expect((await redeem(promoter, code)).body.code).toBe('OFFER_SUSPENDED');
    await w.c.call(incentiveStatusR.POST, 'POST', '', { params: { id: w.offer.id }, body: { action: 'activate' } });
    await w.c.call(sessionStatusR.POST, 'POST', '', { params: { id: s.id }, body: { action: 'close' } });
    await w.c.call(incentiveStatusR.POST, 'POST', '', { params: { id: w.offer.id }, body: { action: 'archive' } });
    expect((await preview(promoter, code)).body.canRedeem).toBe(true); // late redemption is normal
    await EngagementCoupon.updateOne({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await preview(promoter, code)).body).toMatchObject({ canRedeem: false, blockedBy: 'EXPIRED' });
    expect((await redeem(promoter, code)).body.code).toBe('EXPIRED');
    expect((await EngagementCoupon.findOne().lean())?.status).toBe('issued');
  });

  it('only authorized people can see or redeem a coupon, everyone else gets the same 404', async () => {
    const { code, w, s } = await issued();
    const o = await brandWorld('b');
    const outsider = await loginAs((await makeUser(Role.SALES_PROMOTER, { email: 'outsider@test.dev' })).email);
    const strangerVenue = await loginAs((await makeUser(Role.HYPERMARKET, { email: 'hyper-x@test.dev' })).email);
    const pm = await loginAs((await makeUser(Role.PROJECT_MANAGER, { email: 'pm-x@test.dev', hired: true })).email);
    const nobody = await preview(o.c, 'AAAA-AAAA-AAAA');
    for (const c of [outsider, strangerVenue, pm, o.c]) {
      const p = await preview(c, code);
      const r = await redeem(c, code);
      expect([p.status, r.status]).toEqual([404, 404]);
      expect(p.body).toEqual(nobody.body);
    }
    // the venue that owns the stand redeems only after an explicit grant
    const venue = await loginAs(w.hyper.email);
    expect((await preview(venue, code)).status).toBe(404);
    await w.c.call(accessR.POST, 'POST', '', { params: { id: s.id }, body: { email: w.hyper.email, permissions: ['redeem'] } });
    expect((await redeem(venue, code)).status).toBe(200);
    // a grant limited to `operate` cannot redeem
    const second = (await submit(tokenOf(s.id), good)).body.coupon.code;
    await w.c.call(accessR.POST, 'POST', '', { params: { id: s.id }, body: { email: 'pm-x@test.dev', permissions: ['operate'] } });
    expect((await redeem(pm, second)).status).toBe(404);
    expect((await anon().call(await import('@/app/api/engagement/redemptions/route').then((m) => m.POST), 'POST', '/api/engagement/redemptions', { body: { code, idempotencyKey: uuid() } })).status).toBe(401);
  });
});

describe('engagement: analytics and exports', () => {
  async function scenario() {
    const w = await brandWorld('a');
    const tunis = await liveSession(w, { name: 'Tunis' });
    const ariana = await liveSession(w, { name: 'Ariana' });
    const promoter = await loginAs(w.promoter.email);
    const submitN = async (id: string, ratings: number[], redeemCount: number) => {
      const codes: string[] = [];
      for (const r of ratings) codes.push((await submit(tokenOf(id), { overall: r })).body.coupon.code);
      for (const c of codes.slice(0, redeemCount)) expect((await redeem(promoter, c)).status).toBe(200);
    };
    await submitN(tunis.id, [5, 4, 5, 3], 3);
    await submitN(ariana.id, [2, 3], 0);
    return { w, tunis, ariana, promoter };
  }

  it('computes counts, cohort redemption rate and average rating from stored rows', async () => {
    const { w, tunis, ariana } = await scenario();
    const a = (await w.c.call(analyticsR.GET, 'GET', '/api/engagement/analytics')).body;
    expect(a.totals).toMatchObject({ sessions: 2, responses: 6, couponsIssued: 6, couponsRedeemed: 3, redemptionRate: 0.5, ratingCount: 6 });
    expect(a.totals.avgRating).toBe(3.67);
    const byName = Object.fromEntries(a.sessions.map((s: { name: string }) => [s.name, s]));
    expect(byName.Tunis).toMatchObject({ responses: 4, couponsIssued: 4, couponsRedeemed: 3, redemptionRate: 0.75, avgRating: 4.25, ratingCount: 4, progress: 0.08 });
    expect(byName.Ariana).toMatchObject({ redemptionRate: 0, avgRating: 2.5 });
    expect(a.ratingComparability).toBe('comparable');
    const overall = a.distributions.find((d: { questionId: string }) => d.questionId === 'overall');
    expect(overall.answered).toBe(6);
    expect(overall.options.find((o: { id: string }) => o.id === '5').count).toBe(2);
    expect(a.trend[0]).toMatchObject({ responses: 6, couponsIssued: 6, redemptions: 3 });
    const one = (await w.c.call(analyticsR.GET, 'GET', `/api/engagement/analytics?sessionIds=${ariana.id}`)).body;
    expect(one.totals.sessions).toBe(1);
    expect(one.sessions[0].id).toBe(ariana.id);
    expect(tunis.id).not.toBe(ariana.id);
  });

  it('shows "not available" (null) for zero denominators and filters by each timestamp', async () => {
    const w = await brandWorld();
    const s = await liveSession(w, { name: 'Vide' });
    const empty = (await w.c.call(analyticsR.GET, 'GET', '/api/engagement/analytics')).body;
    expect(empty.totals).toMatchObject({ responses: 0, couponsIssued: 0, redemptionRate: null, avgRating: null });
    expect(empty.sessions[0]).toMatchObject({ redemptionRate: null, avgRating: null, progress: 0 });
    await submit(tokenOf(s.id), { overall: 5 });
    const past = (await w.c.call(analyticsR.GET, 'GET', `/api/engagement/analytics?from=${dayStr(-10)}&to=${dayStr(-5)}`)).body;
    expect(past.totals).toMatchObject({ responses: 0, redemptionRate: null });
    const now = (await w.c.call(analyticsR.GET, 'GET', `/api/engagement/analytics?from=${dayStr(0)}&to=${dayStr(0)}`)).body;
    expect(now.totals.responses).toBe(1);
  });

  it('is scoped to the brand and exports the same scope as CSV and PDF', async () => {
    const { w } = await scenario();
    const o = await brandWorld('b');
    const mine = (await o.c.call(analyticsR.GET, 'GET', '/api/engagement/analytics')).body;
    expect(mine.totals.sessions).toBe(0);
    expect((await o.c.call(analyticsR.GET, 'GET', `/api/engagement/analytics?sessionIds=${(await EngagementSession.findOne().lean())!._id}`)).body.totals.sessions).toBe(0);
    const csv = await w.c.call(exportR.GET, 'GET', '/api/engagement/analytics/export?format=csv&kind=summary');
    expect(csv.headers.get('content-type')).toContain('text/csv');
    expect(csv.body).toContain('Tunis');
    expect((await o.c.call(exportR.GET, 'GET', '/api/engagement/analytics/export?format=csv&kind=summary')).body).not.toContain('Tunis');
    const rows = (await w.c.call(exportR.GET, 'GET', '/api/engagement/analytics/export?format=csv&kind=responses')).body as string;
    expect(rows.split('\r\n').filter(Boolean)).toHaveLength(7);
    expect(((await o.c.call(exportR.GET, 'GET', '/api/engagement/analytics/export?format=csv&kind=responses')).body as string).split('\r\n').filter(Boolean)).toHaveLength(1);
    const pdf = await w.c.call(exportR.GET, 'GET', '/api/engagement/analytics/export?format=pdf');
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
  });

  it('labels demonstration data', async () => {
    const w = await brandWorld();
    const s = await liveSession(w);
    await EngagementSession.updateOne({ _id: s.id }, { $set: { isDemo: true } });
    expect((await w.c.call(analyticsR.GET, 'GET', '/api/engagement/analytics')).body.demo).toBe(true);
  });
});
