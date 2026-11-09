import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { GET as mediaRoute } from '@/app/api/ai-interviews/[id]/answers/[index]/media/route';
import { POST as answerRoute } from '@/app/api/ai-interviews/[id]/answers/[index]/route';
import { POST as nextRoute } from '@/app/api/ai-interviews/[id]/next/route';
import { GET as oneRoute } from '@/app/api/ai-interviews/[id]/route';
import { POST as startRoute } from '@/app/api/ai-interviews/[id]/start/route';
import { GET as mineRoute } from '@/app/api/ai-interviews/me/route';
import { POST as draftRoute } from '@/app/api/ai-interviews/questions/route';
import { GET as listRoute, POST as inviteRoute } from '@/app/api/ai-interviews/route';
import { POST as reanalyzeRoute } from '@/app/api/ai-interviews/[id]/reanalyze/route';
import { transcribe } from '@/lib/ai-interviews/ai';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { AiInterview } from '@/models/AiInterview';
import { Application } from '@/models/Application';
import { JobOffer } from '@/models/JobOffer';
import { Notification, NotificationType } from '@/models/Notification';
import { Session } from '@/models/Session';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

// No GROQ_API_KEY in .env.test: questions come from the bank and the analysis from answer length (the fallbacks),
// so these tests never call Groq.

// Whisper is controlled here; by default it behaves as without a key (null: no transcript made).
vi.mock('@/lib/ai-interviews/ai', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/ai-interviews/ai')>()),
  transcribe: vi.fn(async () => null),
}));

async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}

/** The first bytes of a WebM file, enough for the format check. */
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81, 0x01]);

function answerForm(opts: { media?: Uint8Array; video?: boolean; transcript?: string; duration?: number }) {
  const form = new FormData();
  if (opts.media) form.append('media', new Blob([opts.media as BlobPart], { type: 'video/webm' }), 'answer');
  if (opts.media) form.append('kind', opts.video === false ? 'audio' : 'video');
  form.append('durationSeconds', String(opts.duration ?? 30));
  form.append('transcript', opts.transcript ?? '');
  return form;
}

const invite = (c: Client, applicationId: string) => c.call(inviteRoute, 'POST', '/api/ai-interviews', { body: { applicationId } });
const start = (c: Client, id: string) => c.call(startRoute, 'POST', `/api/ai-interviews/${id}/start`, { body: { consent: true }, params: { id } });
const next = (c: Client, id: string) => c.call(nextRoute, 'POST', `/api/ai-interviews/${id}/next`, { params: { id } });
const answer = (c: Client, id: string, index: number, form: FormData) =>
  c.call(answerRoute, 'POST', `/api/ai-interviews/${id}/answers/${index}`, { form, params: { id, index: String(index) } });

describe('Recorded interviews with AI questions', () => {
  beforeAll(async () => {
    await connectDb();
    await Promise.all([User.init(), Session.init(), AiInterview.init(), Application.init(), JobOffer.init(), Notification.init()]);
  });
  afterAll(() => mongoose.disconnect());
  beforeEach(async () => {
    await Promise.all([User.deleteMany({}), Session.deleteMany({}), AiInterview.deleteMany({}), Application.deleteMany({}), JobOffer.deleteMany({}), Notification.deleteMany({})]);
  });

  async function setup() {
    const pmUser = await makeUser(Role.PROJECT_MANAGER, { hired: true });
    const agentUser = await makeUser(Role.SALES_PROMOTER, { hired: true });
    const offer = await JobOffer.create({
      ownerId: pmUser._id,
      targetRole: Role.SALES_PROMOTER,
      title: 'Animation dégustation',
      description: 'Stand de dégustation en hypermarché.',
      headcount: 2,
      city: 'Tunis, La Marsa',
      startDate: new Date(Date.now() + 10 * 86_400_000),
      endDate: new Date(Date.now() + 12 * 86_400_000),
      schedule: { days: ['monday'], from: '09:00', to: '17:00' },
      payCents: 60_000,
      payUnit: 'DAY',
      status: 'OPEN',
    });
    const application = await Application.create({ offerId: offer._id, applicantId: agentUser._id, score: 50 });
    return { pmUser, agentUser, offer, applicationId: String(application._id), pm: await loginAs(pmUser.email), agent: await loginAs(agentUser.email) };
  }

  it('runs the whole interview: invite, consent, three answers, analysis, results', async () => {
    const { pm, agent, agentUser, pmUser, offer, applicationId } = await setup();

    const invited = await invite(pm, applicationId);
    expect(invited.status).toBe(201);
    expect(invited.body).toMatchObject({ status: 'INVITED', questionCount: 3, answered: 0 });
    expect(invited.body.questions).toHaveLength(3);
    const id = invited.body.id;
    expect(await Notification.countDocuments({ userId: agentUser._id, type: NotificationType.AI_INTERVIEW_INVITED })).toBe(1);
    expect((await invite(pm, applicationId)).body.code).toBe('ALREADY_INVITED');

    const mine = await agent.call(mineRoute, 'GET', '/api/ai-interviews/me');
    expect(mine.body.items).toEqual([expect.objectContaining({ id, status: 'INVITED', offerTitle: 'Animation dégustation' })]);
    expect(mine.body.items[0]).not.toHaveProperty('questions'); // no question in advance
    expect((await next(agent, id)).body.code).toBe('NOT_STARTED');
    expect((await agent.call(startRoute, 'POST', `/api/ai-interviews/${id}/start`, { body: { consent: false }, params: { id } })).status).toBe(400);
    expect((await start(agent, id)).body.status).toBe('IN_PROGRESS');

    const q0 = await next(agent, id);
    expect(q0.body).toMatchObject({ done: false, index: 0, total: 3, prepSeconds: 60, answerSeconds: 120 });
    expect((await next(agent, id)).body).toMatchObject({ index: 0 }); // after a reload: the same question
    expect((await answer(agent, id, 0, answerForm({ media: WEBM, transcript: 'Je suis animatrice depuis deux ans en grande surface.' }))).body).toMatchObject({ done: false, answered: 1 });
    expect((await answer(agent, id, 0, answerForm({ transcript: 'encore' }))).body.code).toBe('NOT_OPEN');

    expect((await next(agent, id)).body.index).toBe(1);
    await answer(agent, id, 1, answerForm({ media: WEBM, video: false, transcript: 'Lors du lancement d un yaourt, j ai fait goûter plus de deux cents clients par jour.' }));
    expect((await next(agent, id)).body.index).toBe(2);
    const last = await answer(agent, id, 2, answerForm({ transcript: '' }));
    expect(last.body).toMatchObject({ done: true, total: 3 });
    expect((await next(agent, id)).body.code).toBe('FINISHED');

    const list = await pm.call(listRoute, 'GET', `/api/ai-interviews?offerId=${offer._id}`);
    expect(list.status).toBe(200);
    const result = list.body.items[0];
    expect(result).toMatchObject({ status: 'ANALYZED', consentAt: expect.any(String) });
    expect(result.questions[0]).toMatchObject({ transcriptSource: 'BROWSER', hasMedia: true, mediaType: 'video/webm' });
    expect(result.questions[1]).toMatchObject({ hasMedia: true, mediaType: 'audio/webm' }); // no camera: audio only
    expect(result.questions[2]).toMatchObject({ transcript: '', transcriptSource: 'NONE', hasMedia: false });
    expect(result.analysis).toMatchObject({ source: 'RULES', perQuestion: expect.any(Array) });
    expect(result.analysis.perQuestion[2].score).toBe(1);
    expect(await Notification.countDocuments({ userId: pmUser._id, type: NotificationType.AI_INTERVIEW_COMPLETED })).toBe(1);

    const video = await pm.call(mediaRoute, 'GET', `/api/ai-interviews/${id}/answers/0/media`, { params: { id, index: '0' } });
    expect(video.status).toBe(200);
    expect(video.headers.get('content-type')).toBe('video/webm');
    const part = await pm.call(mediaRoute, 'GET', `/api/ai-interviews/${id}/answers/0/media`, { params: { id, index: '0' }, headers: { range: 'bytes=0-3' } });
    expect(part.status).toBe(206); // the player can seek
    expect(part.headers.get('content-range')).toBe(`bytes 0-3/${WEBM.length}`);
    expect((await pm.call(mediaRoute, 'GET', `/api/ai-interviews/${id}/answers/2/media`, { params: { id, index: '2' } })).status).toBe(404);
    expect((await agent.call(mediaRoute, 'GET', `/api/ai-interviews/${id}/answers/0/media`, { params: { id, index: '0' } })).status).toBe(403);

    // The agent sees their progress only, never the analysis.
    const own = await agent.call(oneRoute, 'GET', `/api/ai-interviews/${id}`, { params: { id } });
    expect(own.body.status).toBe('ANALYZED');
    expect(own.body).not.toHaveProperty('analysis');
  });

  it('lets the project manager read and edit the questions before sending them', async () => {
    const { pm, agent, agentUser, applicationId } = await setup();
    const draft = await pm.call(draftRoute, 'POST', '/api/ai-interviews/questions', { body: { applicationId } });
    expect(draft.status).toBe(200);
    expect(draft.body).toMatchObject({ source: 'RULES' }); // no AI key in tests: the question bank
    expect(draft.body.questions).toHaveLength(3);
    // A draft saves nothing and tells nobody.
    expect(await AiInterview.countDocuments()).toBe(0);
    expect(await Notification.countDocuments({ userId: agentUser._id })).toBe(0);
    expect((await agent.call(draftRoute, 'POST', '/api/ai-interviews/questions', { body: { applicationId } })).status).toBe(403);

    const edited = [draft.body.questions[0], 'Quelle expérience avez-vous de la vente de produits laitiers ?'];
    const sent = await pm.call(inviteRoute, 'POST', '/api/ai-interviews', { body: { applicationId, questions: edited } });
    expect(sent.status).toBe(201);
    expect(sent.body.questions.map((q: { text: string }) => q.text)).toEqual(edited);
    expect(sent.body.questionCount).toBe(2);
    expect((await pm.call(draftRoute, 'POST', '/api/ai-interviews/questions', { body: { applicationId } })).body.code).toBe('ALREADY_INVITED');
  });

  it('refuses edited questions that are empty, too short or too many', async () => {
    const { pm, applicationId } = await setup();
    for (const questions of [[], ['Court ?'], Array.from({ length: 7 }, (_, i) => `Question numéro ${i + 1} assez longue ?`)]) {
      expect((await pm.call(inviteRoute, 'POST', '/api/ai-interviews', { body: { applicationId, questions } })).status).toBe(400);
    }
  });

  it('does not take a transcription failure for an empty answer, and recovers from the stored recording', async () => {
    const { pm, agent, pmUser, offer, applicationId } = await setup();
    const { body } = await invite(pm, applicationId);
    const id = body.id;
    const reanalyze = (c: Client) => c.call(reanalyzeRoute, 'POST', `/api/ai-interviews/${id}/reanalyze`, { params: { id } });
    expect((await reanalyze(pm)).body.code).toBe('NOT_FINISHED');

    await start(agent, id);
    for (let i = 0; i < 3; i++) {
      await next(agent, id);
      await answer(agent, id, i, answerForm({ media: WEBM }));
    }
    const failed = (await pm.call(listRoute, 'GET', `/api/ai-interviews?offerId=${offer._id}`)).body.items[0];
    expect(failed.questions.map((q: { transcriptSource: string }) => q.transcriptSource)).toEqual(['FAILED', 'FAILED', 'FAILED']);
    expect(failed.analysis).toMatchObject({ incomplete: true, overall: 0 });
    expect(failed.analysis.perQuestion.every((q: { score?: number }) => q.score === undefined)).toBe(true);
    const note = await Notification.findOne({ userId: pmUser._id, type: NotificationType.AI_INTERVIEW_COMPLETED }).lean();
    expect(note?.message).toContain('could not be transcribed');
    expect(note?.message).not.toContain('/100');

    // Only the project manager who owns the offer can run it again.
    const otherPm = await loginAs((await makeUser(Role.PROJECT_MANAGER, { email: 'other-pm@test.dev', hired: true })).email);
    expect((await reanalyze(otherPm)).status).toBe(404);
    expect((await reanalyze(agent)).status).toBe(403);

    // Whisper is back: the recordings kept in GridFS are transcribed and the analysis is complete.
    vi.mocked(transcribe).mockResolvedValue('Je suis animatrice depuis deux ans et j ai fait goûter de nombreux clients.');
    const redone = await reanalyze(pm);
    vi.mocked(transcribe).mockResolvedValue(null);
    expect(redone.status).toBe(200);
    expect(redone.body.questions[0]).toMatchObject({ transcriptSource: 'WHISPER', hasMedia: true });
    expect(redone.body.analysis.incomplete).toBeFalsy();
    expect(redone.body.analysis.overall).toBeGreaterThan(0);
    expect(redone.body.analysis.perQuestion[0].score).toBeGreaterThan(1);

    // A complete analysis by AI is not redone (it would spend the free quota).
    await AiInterview.updateOne({ _id: id }, { $set: { 'analysis.source': 'AI' } });
    expect((await reanalyze(pm)).body.code).toBe('ALREADY_ANALYZED');
  });

  it('refuses a recording that is not a video or audio file', async () => {
    const { pm, agent, applicationId } = await setup();
    const { body } = await invite(pm, applicationId);
    await start(agent, body.id);
    await next(agent, body.id);
    const r = await answer(agent, body.id, 0, answerForm({ media: new TextEncoder().encode('<script>alert(1)</script>') }));
    expect(r.body.code).toBe('MEDIA_FORMAT');
  });

  it('closes a question left past its time and expires a late interview', async () => {
    const { pm, agent, applicationId } = await setup();
    const { body } = await invite(pm, applicationId);
    await start(agent, body.id);
    await next(agent, body.id);
    await AiInterview.updateOne({ _id: body.id }, { $set: { 'answers.0.openedAt': new Date(Date.now() - 10 * 60_000) } });
    expect((await answer(agent, body.id, 0, answerForm({ transcript: 'trop tard' }))).body.code).toBe('TIME_UP');
    expect((await next(agent, body.id)).body.index).toBe(1); // the late question is closed with no answer

    await AiInterview.updateOne({ _id: body.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await agent.call(mineRoute, 'GET', '/api/ai-interviews/me')).body.items[0].status).toBe('EXPIRED');
    expect((await next(agent, body.id)).body.code).toBe('EXPIRED');
    expect((await invite(pm, applicationId)).status).toBe(201); // a new interview after expiry
  });

  it('keeps each interview to its project manager and its agent', async () => {
    const { pm, agent, offer, applicationId } = await setup();
    const otherPm = await loginAs((await makeUser(Role.PROJECT_MANAGER, { email: 'other-pm@test.dev', hired: true })).email);
    const applicantPm = await loginAs((await makeUser(Role.PROJECT_MANAGER, { email: 'applicant-pm@test.dev' })).email);
    const otherAgent = await loginAs((await makeUser(Role.SALES_PROMOTER, { email: 'other-agent@test.dev', hired: true })).email);

    expect((await invite(otherPm, applicationId)).status).toBe(404); // not their offer
    expect((await invite(applicantPm, applicationId)).status).toBe(403); // not hired yet
    expect((await invite(agent, applicationId)).status).toBe(403); // wrong role
    expect((await invite(new Client(), applicationId)).status).toBe(401);

    const { body } = await invite(pm, applicationId);
    expect((await otherPm.call(listRoute, 'GET', `/api/ai-interviews?offerId=${offer._id}`)).status).toBe(404);
    expect((await agent.call(listRoute, 'GET', `/api/ai-interviews?offerId=${offer._id}`)).status).toBe(403);
    expect((await otherAgent.call(oneRoute, 'GET', `/api/ai-interviews/${body.id}`, { params: { id: body.id } })).status).toBe(404);
    expect((await start(otherAgent, body.id)).status).toBe(404);

    await Application.updateOne({ _id: applicationId }, { $set: { status: 'REJECTED' } });
    await AiInterview.deleteMany({});
    expect((await invite(pm, applicationId)).body.code).toBe('INVALID_STATUS');
  });
});
