import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as assistedR from '@/app/api/engagement/sessions/[id]/assisted/route';
import * as captureR from '@/app/api/engagement/sessions/[id]/capture/route';
import * as accessR from '@/app/api/engagement/sessions/[id]/access/route';
import * as responsesR from '@/app/api/engagement/sessions/[id]/responses/route';
import * as sessionStatusR from '@/app/api/engagement/sessions/[id]/status/route';
import * as incentivesR from '@/app/api/engagement/incentives/route';
import * as incentiveStatusR from '@/app/api/engagement/incentives/[id]/status/route';
import * as sessionsR from '@/app/api/engagement/sessions/route';
import * as surveyPublishR from '@/app/api/engagement/surveys/[id]/publish/route';
import * as surveysR from '@/app/api/engagement/surveys/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { EngagementCoupon } from '@/models/EngagementCoupon';
import { EngagementResponse } from '@/models/EngagementResponse';
import { Client, makeUser } from './helpers';
import { anon, brandWorld, dayStr, hex, initModels, liveSession, loginAs, QUESTIONS, sessionBody, uuid, wipe, type World } from './engagement-helpers';

delete process.env.GROQ_API_KEY;
beforeAll(async () => {
  await connectDb();
  await initModels();
});
afterAll(() => mongoose.disconnect());
beforeEach(wipe);

const entry = (surveyId: string, over: Record<string, unknown> = {}) => ({ entryId: uuid(), surveyId, variantKey: null, capturedAt: new Date(Date.now() - 60_000).toISOString(), answers: { overall: 4, comment: 'Saisi au stand' }, ...over });
const sync = (c: Client, id: string, entries: unknown[]) => c.call(assistedR.POST, 'POST', '', { params: { id }, body: { entries } });

describe('assisted capture: definition', () => {
  it('gives an operator the pinned version, and nobody else', async () => {
    const w = await brandWorld('a');
    const s = await liveSession(w);
    const p = await loginAs(w.promoter.email);
    const def = (await p.call(captureR.GET, 'GET', '', { params: { id: s.id } })).body;
    expect(def.variants).toHaveLength(1);
    expect(def.variants[0]).toMatchObject({ key: null, surveyId: w.survey.id, survey: { title: 'Satisfaction yaourt' } });
    expect(def.session).toMatchObject({ id: s.id, status: 'live' });
    expect(JSON.stringify(def)).not.toMatch(/companyId|metric/);
    const o = await brandWorld('b');
    const stranger = await loginAs((await makeUser(Role.SALES_PROMOTER, { email: 'stranger@test.dev' })).email);
    for (const c of [o.c, stranger]) expect((await c.call(captureR.GET, 'GET', '', { params: { id: s.id } })).status).toBe(404);
    const hyper = await loginAs(w.hyper.email);
    expect((await hyper.call(captureR.GET, 'GET', '', { params: { id: s.id } })).status).toBe(403);
    // a grant limited to `redeem` is not enough
    const pm = await makeUser(Role.PROJECT_MANAGER, { email: 'pm-cap@test.dev', hired: true });
    await w.c.call(accessR.POST, 'POST', '', { params: { id: s.id }, body: { email: pm.email, permissions: ['redeem'] } });
    expect((await (await loginAs(pm.email)).call(captureR.GET, 'GET', '', { params: { id: s.id } })).status).toBe(404);
    expect((await anon().call(captureR.GET, 'GET', '', { params: { id: s.id } })).status).toBe(401);
  });
});

describe('assisted capture: upload', () => {
  it('stores entries as feedback only: no coupon is issued, whatever the offer', async () => {
    const w = await brandWorld();
    const s = await liveSession(w);
    const p = await loginAs(w.promoter.email);
    const e = entry(w.survey.id);
    const r = await sync(p, s.id, [e]);
    expect(r.body.results).toEqual([{ entryId: e.entryId, status: 'saved' }]);
    const row = (await EngagementResponse.findOne().lean())!;
    expect(row).toMatchObject({ source: 'assisted', couponOutcome: 'none_assisted', rating: 4, surveyVersion: 1 });
    expect(String(row.assistedBy)).toBe(String(w.promoter._id));
    expect(row.submittedAt.toISOString()).toBe(e.capturedAt);
    expect(await EngagementCoupon.countDocuments()).toBe(0);
    const list = (await w.c.call(responsesR.GET, 'GET', '', { params: { id: s.id } })).body.items[0];
    expect(list).toMatchObject({ source: 'assisted', couponOutcome: 'none_assisted' });
  });

  it('is idempotent: a retried or partly retried batch never duplicates', async () => {
    const w = await brandWorld();
    const s = await liveSession(w);
    const p = await loginAs(w.promoter.email);
    const [a, b, c] = [entry(w.survey.id), entry(w.survey.id), entry(w.survey.id)];
    expect((await sync(p, s.id, [a, b])).body.results.map((x: { status: string }) => x.status)).toEqual(['saved', 'saved']);
    expect((await sync(p, s.id, [a, b, c])).body.results.map((x: { status: string }) => x.status)).toEqual(['duplicate', 'duplicate', 'saved']);
    const [x, y] = await Promise.all([sync(p, s.id, [entry(w.survey.id, { entryId: a.entryId })]), sync(p, s.id, [entry(w.survey.id, { entryId: a.entryId })])]);
    expect([x, y].every((r) => r.body.results[0].status === 'duplicate')).toBe(true);
    expect(await EngagementResponse.countDocuments()).toBe(3);
  });

  it('rejects each bad entry on its own, with a reason, without blocking the good ones', async () => {
    const w = await brandWorld();
    const s = await liveSession(w);
    const p = await loginAs(w.promoter.email);
    const other = (await w.c.call(surveysR.POST, 'POST', '/api/engagement/surveys', { body: { title: 'Autre', questions: QUESTIONS } })).body;
    await w.c.call(surveyPublishR.POST, 'POST', '', { params: { id: other.id } });
    const good = entry(w.survey.id);
    const wrongVersion = entry(other.id);
    const invalid = entry(w.survey.id, { answers: { overall: 9 } });
    const hidden = entry(w.survey.id, { answers: { overall: 5, why_low: 'price' } });
    const early = entry(w.survey.id, { capturedAt: new Date(Date.now() - 3 * 86_400_000).toISOString() });
    const future = entry(w.survey.id, { capturedAt: new Date(Date.now() + 3_600_000).toISOString() });
    const variant = entry(w.survey.id, { variantKey: 'B' });
    const r = await sync(p, s.id, [good, wrongVersion, invalid, hidden, early, future, variant]);
    expect(r.body.results.map((x: { status: string; reason?: string }) => x.reason ?? x.status)).toEqual(['saved', 'VERSION_MISMATCH', 'ANSWERS_INVALID', 'ANSWERS_INVALID', 'OUTSIDE_WINDOW', 'OUTSIDE_WINDOW', 'VERSION_MISMATCH']);
    expect(await EngagementResponse.countDocuments()).toBe(1);
    expect((await sync(p, s.id, [])).status).toBe(400);
    expect((await sync(p, s.id, Array.from({ length: 51 }, () => entry(w.survey.id)))).status).toBe(400);
    expect((await sync(p, s.id, [{ ...entry(w.survey.id), extra: 1 }])).status).toBe(400);
  });

  it('keeps the version that was on screen after the survey moves on, and works after the session closed', async () => {
    const w = await brandWorld();
    const s = await liveSession(w);
    const p = await loginAs(w.promoter.email);
    await w.c.call(sessionStatusR.POST, 'POST', '', { params: { id: s.id }, body: { action: 'close' } }); // closed while the device was offline
    const e = entry(w.survey.id);
    expect((await sync(p, s.id, [e])).body.results[0].status).toBe('saved');
    expect((await EngagementResponse.findOne().lean())?.surveyVersion).toBe(1);
    await w.c.call(sessionStatusR.POST, 'POST', '', { params: { id: s.id }, body: { action: 'archive' } });
    expect((await sync(p, s.id, [entry(w.survey.id)])).body.results[0].reason).toBe('SESSION_NOT_ACCEPTING');
  });

  it('refuses drafts, strangers, other brands and non-operators', async () => {
    const w = await brandWorld('a');
    const o = await brandWorld('b');
    const draft = (await w.c.call(sessionsR.POST, 'POST', '/api/engagement/sessions', { body: sessionBody(w) })).body;
    const p = await loginAs(w.promoter.email);
    expect((await sync(p, draft.id, [entry(w.survey.id)])).body.results[0].reason).toBe('SESSION_NOT_ACCEPTING');
    const s = await liveSession(w, { name: 'Live' });
    expect((await sync(o.c, s.id, [entry(w.survey.id)])).status).toBe(404);
    expect((await sync(await loginAs((await makeUser(Role.SALES_PROMOTER, { email: 'x@test.dev' })).email), s.id, [entry(w.survey.id)])).status).toBe(404);
    expect((await sync(await loginAs(w.hyper.email), s.id, [entry(w.survey.id)])).status).toBe(403);
    expect((await sync(anon(), s.id, [entry(w.survey.id)])).status).toBe(401);
    expect((await sync(w.c, hex(), [entry(w.survey.id)])).status).toBe(404);
    expect(await EngagementResponse.countDocuments()).toBe(0);
  });
});

describe('assisted capture with an A/B experiment', () => {
  async function experimentSession(w: World) {
    const b = (await w.c.call(surveysR.POST, 'POST', '/api/engagement/surveys', { body: { title: 'Enquête alternative', questions: QUESTIONS, campaignId: String(w.campaign._id) } })).body;
    await w.c.call(surveyPublishR.POST, 'POST', '', { params: { id: b.id } });
    const o = (await w.c.call(incentivesR.POST, 'POST', '/api/engagement/incentives', { body: { campaignId: String(w.campaign._id), title: '2 TND', discount: 2, validFrom: dayStr(-1), validTo: dayStr(5), maxQuantity: 10 } })).body;
    await w.c.call(incentiveStatusR.POST, 'POST', '', { params: { id: o.id }, body: { action: 'activate' } });
    const s = await liveSession(w, { experiment: { name: 'AB', labelA: 'A', labelB: 'B', surveyId: b.id, incentiveId: o.id } });
    return { s, b };
  }

  it('hands both variants to the device and records the variant each entry showed', async () => {
    const w = await brandWorld();
    const { s, b } = await experimentSession(w);
    const p = await loginAs(w.promoter.email);
    const def = (await p.call(captureR.GET, 'GET', '', { params: { id: s.id } })).body;
    expect(def.variants.map((v: { key: string; surveyId: string }) => [v.key, v.surveyId])).toEqual([['A', w.survey.id], ['B', b.id]]);
    const r = await sync(p, s.id, [entry(w.survey.id, { variantKey: 'A' }), entry(b.id, { variantKey: 'B' }), entry(b.id, { variantKey: 'A' }), entry(w.survey.id, { variantKey: null })]);
    expect(r.body.results.map((x: { status: string; reason?: string }) => x.reason ?? x.status)).toEqual(['saved', 'saved', 'VERSION_MISMATCH', 'VERSION_MISMATCH']);
    expect((await EngagementResponse.find().sort({ variantKey: 1 }).lean()).map((x) => [x.variantKey, String(x.surveyId)])).toEqual([['A', w.survey.id], ['B', b.id]]);
  });
});
