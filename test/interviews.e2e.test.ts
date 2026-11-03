import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { PATCH as updateRoute } from '@/app/api/interviews/[id]/route';
import { GET as mineRoute } from '@/app/api/interviews/me/route';
import { GET as listRoute, POST as scheduleRoute } from '@/app/api/interviews/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { Interview } from '@/models/Interview';
import { Notification, NotificationType } from '@/models/Notification';
import { Session } from '@/models/Session';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}

/** An ISO date n days from now. */
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

const schedule = (c: Client, body: Record<string, unknown>) => c.call(scheduleRoute, 'POST', '/api/interviews', { body });
const mine = (c: Client) => c.call(mineRoute, 'GET', '/api/interviews/me');
const update = (c: Client, id: string, body: Record<string, unknown>) => c.call(updateRoute, 'PATCH', `/api/interviews/${id}`, { body, params: { id } });

describe('Online interviews between HR and project manager applicants', () => {
  beforeAll(async () => {
    await connectDb();
    await Promise.all([User.init(), Session.init(), Interview.init(), Notification.init()]);
  });
  afterAll(() => mongoose.disconnect());
  beforeEach(async () => {
    await Promise.all([User.deleteMany({}), Session.deleteMany({}), Interview.deleteMany({}), Notification.deleteMany({})]);
  });

  async function setup() {
    const hrUser = await makeUser(Role.HR_MANAGER);
    const applicant = await makeUser(Role.PROJECT_MANAGER, { email: 'applicant@test.dev' });
    return { hrUser, applicant, hr: await loginAs(hrUser.email), pm: await loginAs(applicant.email) };
  }

  it('HR schedules an interview with a Jitsi room; the applicant is notified and sees the link', async () => {
    const { hr, pm, applicant } = await setup();
    const r = await schedule(hr, { candidateId: String(applicant._id), scheduledAt: inDays(2), durationMinutes: 45, note: 'Préparez votre parcours.' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ candidateId: String(applicant._id), durationMinutes: 45, provider: 'JITSI', status: 'SCHEDULED', candidateName: Role.PROJECT_MANAGER });
    expect(r.body.meetUrl).toMatch(/^https:\/\/meet\.jit\.si\/ThirdEye-Entretien-[a-f\d]{24}$/);

    const notes = await Notification.find({ userId: applicant._id }).lean();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ type: NotificationType.INTERVIEW_SCHEDULED, link: '/profil', read: false });

    // The applicant is not hired yet: the self-service route still answers.
    const list = await mine(pm);
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ meetUrl: r.body.meetUrl, note: 'Préparez votre parcours.' });

    const all = await hr.call(listRoute, 'GET', `/api/interviews?candidateId=${applicant._id}`);
    expect(all.status).toBe(200);
    expect(all.body.items).toHaveLength(1);
  });

  it('keeps a pasted https link and refuses anything else', async () => {
    const { hr, applicant } = await setup();
    const ok = await schedule(hr, { candidateId: String(applicant._id), scheduledAt: inDays(1), meetUrl: 'https://meet.google.com/abc-defg-hij' });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ provider: 'CUSTOM', meetUrl: 'https://meet.google.com/abc-defg-hij', durationMinutes: 30 });
    for (const meetUrl of ['http://meet.google.com/abc', 'javascript:alert(1)', 'pas un lien']) {
      expect((await schedule(hr, { candidateId: String(applicant._id), scheduledAt: inDays(1), meetUrl })).status).toBe(400);
    }
  });

  it('refuses a date in the past or more than a year ahead', async () => {
    const { hr, applicant } = await setup();
    expect((await schedule(hr, { candidateId: String(applicant._id), scheduledAt: inDays(-1) })).body.code).toBe('INTERVIEW_IN_PAST');
    expect((await schedule(hr, { candidateId: String(applicant._id), scheduledAt: inDays(400) })).body.code).toBe('INTERVIEW_TOO_FAR');
  });

  it('only interviews project manager applicants', async () => {
    const { hr } = await setup();
    const hired = await makeUser(Role.PROJECT_MANAGER, { email: 'hired@test.dev', hired: true });
    const promoter = await makeUser(Role.SALES_PROMOTER, { hired: true });
    expect((await schedule(hr, { candidateId: String(hired._id), scheduledAt: inDays(1) })).status).toBe(409);
    expect((await schedule(hr, { candidateId: String(promoter._id), scheduledAt: inDays(1) })).status).toBe(404);
  });

  it('is for HR only; the list of one\'s interviews is for project managers', async () => {
    const { pm, applicant } = await setup();
    const hiredPm = await loginAs((await makeUser(Role.PROJECT_MANAGER, { email: 'boss@test.dev', hired: true })).email);
    const promoter = await loginAs((await makeUser(Role.SALES_PROMOTER, { hired: true })).email);
    const body = { candidateId: String(applicant._id), scheduledAt: inDays(1) };
    expect((await schedule(hiredPm, body)).status).toBe(403); // forbidden role
    expect((await schedule(pm, body)).status).toBe(403); // unhired PM: business route stays closed
    expect((await hiredPm.call(listRoute, 'GET', '/api/interviews')).status).toBe(403);
    expect((await mine(promoter)).status).toBe(403);
    expect((await schedule(new Client(), body)).status).toBe(401);
  });

  it('moving notifies again, cancelling tells the applicant and closes it', async () => {
    const { hr, pm, applicant } = await setup();
    const { body: created } = await schedule(hr, { candidateId: String(applicant._id), scheduledAt: inDays(2) });
    await Notification.updateMany({ userId: applicant._id }, { $set: { read: true } });

    const moved = await update(hr, created.id, { scheduledAt: inDays(3), durationMinutes: 60 });
    expect(moved.status).toBe(200);
    expect(moved.body).toMatchObject({ durationMinutes: 60, meetUrl: created.meetUrl });
    const again = await Notification.find({ userId: applicant._id }).lean();
    expect(again).toHaveLength(1); // rewritten, not duplicated
    expect(again[0].read).toBe(false);

    const cancelled = await update(hr, created.id, { status: 'CANCELLED' });
    expect(cancelled.body.status).toBe('CANCELLED');
    expect(await Notification.countDocuments({ userId: applicant._id, type: NotificationType.INTERVIEW_CANCELLED })).toBe(1);
    expect((await mine(pm)).body.items).toHaveLength(0);
    expect((await update(hr, created.id, { durationMinutes: 30 })).status).toBe(409);
  });
});
