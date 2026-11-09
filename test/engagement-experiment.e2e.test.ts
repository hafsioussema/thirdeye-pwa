import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as experimentR from '@/app/api/engagement/sessions/[id]/experiment/route';
import * as incentivesR from '@/app/api/engagement/incentives/route';
import * as incentiveStatusR from '@/app/api/engagement/incentives/[id]/status/route';
import * as sessionR from '@/app/api/engagement/sessions/[id]/route';
import * as sessionStatusR from '@/app/api/engagement/sessions/[id]/status/route';
import * as sessionsR from '@/app/api/engagement/sessions/route';
import * as surveyPublishR from '@/app/api/engagement/surveys/[id]/publish/route';
import * as surveysR from '@/app/api/engagement/surveys/route';
import * as publicR from '@/app/api/engagement/public/participation/[token]/route';
import * as submitR from '@/app/api/engagement/public/participation/[token]/responses/route';
import { connectDb } from '@/lib/db';
import { variantIndex } from '@/lib/engagement/tokens';
import { EngagementCoupon } from '@/models/EngagementCoupon';
import { EngagementResponse } from '@/models/EngagementResponse';
import { anon, brandWorld, dayStr, hex, initModels, loginAs, QUESTIONS, redeem, sessionBody, uuid, wipe, type World } from './engagement-helpers';

delete process.env.GROQ_API_KEY;
beforeAll(async () => {
  await connectDb();
  await initModels();
});
afterAll(() => mongoose.disconnect());
beforeEach(wipe);

async function altSurvey(w: World, questions: unknown[] = QUESTIONS) {
  const s = (await w.c.call(surveysR.POST, 'POST', '/api/engagement/surveys', { body: { title: 'Enquête alternative', questions, campaignId: String(w.campaign._id) } })).body;
  expect((await w.c.call(surveyPublishR.POST, 'POST', '', { params: { id: s.id } })).status).toBe(200);
  return s as { id: string };
}
async function altOffer(w: World) {
  const o = (await w.c.call(incentivesR.POST, 'POST', '/api/engagement/incentives', { body: { campaignId: String(w.campaign._id), title: '2 TND de réduction', discount: 2, validFrom: dayStr(-1), validTo: dayStr(10), maxQuantity: 100 } })).body;
  await w.c.call(incentiveStatusR.POST, 'POST', '', { params: { id: o.id }, body: { action: 'activate' } });
  return o as { id: string };
}
const exp = (surveyId: string, incentiveId: string | null) => ({ name: 'Test prix', labelA: '1 TND', labelB: '2 TND', surveyId, incentiveId });
async function runningExperiment(w: World, over: { surveyId?: string; incentiveId?: string | null } = {}) {
  const b = await altSurvey(w);
  const o = await altOffer(w);
  const r = await w.c.call(sessionsR.POST, 'POST', '/api/engagement/sessions', { body: sessionBody(w, { experiment: exp(over.surveyId ?? b.id, over.incentiveId === undefined ? o.id : over.incentiveId) }) });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  for (const action of ['schedule', 'open']) expect((await w.c.call(sessionStatusR.POST, 'POST', '', { params: { id: r.body.id }, body: { action } })).status).toBe(200);
  return { id: r.body.id as string, b, o, token: `${r.body.id}.${(await import('@/lib/engagement/tokens')).participationToken(r.body.id, 0).split('.')[1]}` };
}
const info = (token: string, k?: string) => anon().call(publicR.GET, 'GET', `/api/engagement/public/participation/${token}${k ? `?k=${k}` : ''}`, { params: { token } });
const submit = (token: string, answers: Record<string, unknown>, assignmentKey?: string, key = uuid()) =>
  anon().call(submitR.POST, 'POST', '', { params: { token }, body: { submissionKey: key, ...(assignmentKey && { assignmentKey }), answers } });

describe('A/B: stable assignment', () => {
  it('is a pure function of the session and the key, and splits roughly in half', () => {
    const s = 'a'.repeat(24);
    const keys = Array.from({ length: 400 }, () => uuid());
    expect(keys.map((k) => variantIndex(s, k))).toEqual(keys.map((k) => variantIndex(s, k)));
    const b = keys.filter((k) => variantIndex(s, k) === 1).length;
    expect(b).toBeGreaterThan(150);
    expect(b).toBeLessThan(250);
    expect(keys.some((k) => variantIndex(s, k) !== variantIndex('b'.repeat(24), k))).toBe(true); // independent between sessions
  });
});

describe('A/B: setting up an experiment', () => {
  it('needs an explicit, different, comparable, owned variant B', async () => {
    const w = await brandWorld('a');
    const o = await brandWorld('b');
    const b = await altSurvey(w);
    const create = (experiment: unknown) => w.c.call(sessionsR.POST, 'POST', '/api/engagement/sessions', { body: sessionBody(w, { experiment }) });
    expect((await create(exp(w.survey.id, w.offer.id))).body.code).toBe('EXPERIMENT_NO_DIFFERENCE'); // identical to A
    const noScore = await altSurvey(w, [{ id: 'free', type: 'text', prompt: 'Votre avis ?' }]);
    expect((await create(exp(noScore.id, w.offer.id))).body.code).toBe('EXPERIMENT_NOT_COMPARABLE');
    const draft = (await w.c.call(surveysR.POST, 'POST', '/api/engagement/surveys', { body: { title: 'brouillon', questions: QUESTIONS } })).body;
    expect((await create(exp(draft.id, w.offer.id))).body.code).toBe('SURVEY_NOT_PUBLISHED');
    expect((await create(exp((await altSurvey(o)).id, w.offer.id))).status).toBe(404); // another brand's survey
    expect((await create(exp(b.id, o.offer.id))).status).toBe(404); // another brand's offer
    expect((await create({ ...exp(b.id, null), extra: 1 })).status).toBe(400);
    const ok = await create(exp(b.id, null));
    expect(ok.status).toBe(201);
    expect(ok.body.experiment).toMatchObject({ name: 'Test prix', labelA: '1 TND', labelB: '2 TND', survey: { id: b.id, version: 1 }, incentive: null });
  });

  it('is editable in draft only and can be removed', async () => {
    const w = await brandWorld();
    const b = await altSurvey(w);
    const s = (await w.c.call(sessionsR.POST, 'POST', '/api/engagement/sessions', { body: sessionBody(w) })).body;
    expect(s.experiment).toBeNull();
    const added = await w.c.call(sessionR.PATCH, 'PATCH', '', { params: { id: s.id }, body: { experiment: exp(b.id, null) } });
    expect(added.body.experiment.name).toBe('Test prix');
    expect((await w.c.call(sessionR.PATCH, 'PATCH', '', { params: { id: s.id }, body: { experiment: null } })).body.experiment).toBeNull();
    await w.c.call(sessionR.PATCH, 'PATCH', '', { params: { id: s.id }, body: { experiment: exp(b.id, null) } });
    await w.c.call(sessionStatusR.POST, 'POST', '', { params: { id: s.id }, body: { action: 'schedule' } });
    expect((await w.c.call(sessionR.PATCH, 'PATCH', '', { params: { id: s.id }, body: { experiment: null } })).body.code).toBe('SESSION_LOCKED');
  });
});

describe('A/B: running it', () => {
  it('shows each visitor a stable variant and records it with the response and the coupon', async () => {
    const w = await brandWorld();
    const run = await runningExperiment(w);
    const keys = Array.from({ length: 60 }, () => uuid());
    const sessionKey = (k: string) => variantIndex(run.id, k);
    // the same key always sees the same survey and the same offer
    for (const k of keys.slice(0, 6)) {
      const first = await info(run.token, k);
      const again = await info(run.token, k);
      expect(again.body).toEqual(first.body);
      expect(first.body.offer.discount).toBe(sessionKey(k) === 0 ? 1 : 2);
      expect(first.body.survey.title).toBe(sessionKey(k) === 0 ? 'Satisfaction yaourt' : 'Enquête alternative');
    }
    expect(JSON.stringify((await info(run.token, keys[0])).body)).not.toMatch(/experiment|variant|Test prix/i);
    for (const k of keys) expect((await submit(run.token, { overall: 5 }, k)).status).toBe(200);
    const stored = await EngagementResponse.find().lean();
    expect(stored).toHaveLength(60);
    const countB = keys.filter((k) => sessionKey(k) === 1).length;
    expect(stored.filter((r) => r.variantKey === 'B')).toHaveLength(countB);
    expect(stored.filter((r) => r.variantKey === 'A')).toHaveLength(60 - countB);
    expect((await EngagementCoupon.find({ variantKey: 'B' }).lean()).every((c) => c.terms.discount === 2)).toBe(true);
    expect((await EngagementCoupon.find({ variantKey: 'A' }).lean()).every((c) => c.terms.discount === 1)).toBe(true);
    // each response keeps the survey version of its own variant
    const bResp = stored.find((r) => r.variantKey === 'B')!;
    expect(String(bResp.surveyId)).toBe(run.b.id);
  });

  it('needs an assignment key, validates against the visitor\'s variant and keeps retries idempotent', async () => {
    const w = await brandWorld();
    const run = await runningExperiment(w);
    expect((await submit(run.token, { overall: 5 })).body.code).toBe('ASSIGNMENT_REQUIRED');
    expect((await anon().call(submitR.POST, 'POST', '', { params: { token: run.token }, body: { submissionKey: uuid(), assignmentKey: 'not-a-uuid', answers: { overall: 5 } } })).status).toBe(400);
    const k = uuid();
    const key = uuid();
    const [a, b] = await Promise.all([submit(run.token, { overall: 4 }, k, key), submit(run.token, { overall: 4 }, k, key)]);
    expect(a.body.coupon.code).toBe(b.body.coupon.code);
    expect(await EngagementResponse.countDocuments()).toBe(1);
    // a retry with another assignment key still returns the original result
    expect((await submit(run.token, { overall: 4 }, uuid(), key)).body.coupon.code).toBe(a.body.coupon.code);
  });

  it('reports both variants with counts, rates, a difference and no significance claim', async () => {
    const w = await brandWorld();
    const run = await runningExperiment(w);
    const promoter = await loginAs(w.promoter.email);
    const byVariant: Record<'A' | 'B', string[]> = { A: [], B: [] };
    let n = 0;
    while (byVariant.A.length < 4 || byVariant.B.length < 4) {
      const k = uuid();
      const v = variantIndex(run.id, k) === 0 ? 'A' : 'B';
      if (byVariant[v].length >= 4) continue;
      byVariant[v].push((await submit(run.token, { overall: v === 'A' ? 3 : 5 }, k)).body.coupon.code);
      if (++n > 200) throw new Error('unbalanced');
    }
    for (const c of byVariant.B) expect((await redeem(promoter, c)).status).toBe(200);
    for (const c of byVariant.A.slice(0, 1)) expect((await redeem(promoter, c)).status).toBe(200);
    const r = await w.c.call(experimentR.GET, 'GET', '', { params: { id: run.id } });
    expect(r.body.variants[0]).toMatchObject({ key: 'A', label: '1 TND', responses: 4, couponsIssued: 4, couponsRedeemed: 1, redemptionRate: 0.25, avgRating: 3, ratingCount: 4 });
    expect(r.body.variants[1]).toMatchObject({ key: 'B', label: '2 TND', responses: 4, couponsIssued: 4, couponsRedeemed: 4, redemptionRate: 1, avgRating: 5 });
    expect(r.body.difference).toEqual({ redemptionPoints: 75, ratingPoints: 2 });
    expect(r.body.smallSample).toBe(true);
    expect(JSON.stringify(r.body)).not.toMatch(/signific|p-?value|confidence/i);
  });

  it('is brand-only, scoped, and 404 without an experiment', async () => {
    const w = await brandWorld('a');
    const o = await brandWorld('b');
    const run = await runningExperiment(w);
    const plain = (await w.c.call(sessionsR.POST, 'POST', '/api/engagement/sessions', { body: sessionBody(w, { name: 'Sans expérience' }) })).body;
    expect((await w.c.call(experimentR.GET, 'GET', '', { params: { id: plain.id } })).body.code).toBe('NO_EXPERIMENT');
    expect((await o.c.call(experimentR.GET, 'GET', '', { params: { id: run.id } })).status).toBe(404);
    expect((await (await loginAs(w.promoter.email)).call(experimentR.GET, 'GET', '', { params: { id: run.id } })).status).toBe(403);
    expect((await anon().call(experimentR.GET, 'GET', '', { params: { id: hex() } })).status).toBe(401);
  });

  it('refuses to open when variant B is no longer published (version in use cannot be archived)', async () => {
    const w = await brandWorld();
    const run = await runningExperiment(w);
    const archive = await w.c.call((await import('@/app/api/engagement/surveys/[id]/archive/route')).POST, 'POST', '', { params: { id: run.b.id } });
    expect(archive.body.code).toBe('SURVEY_IN_USE');
  });
});
