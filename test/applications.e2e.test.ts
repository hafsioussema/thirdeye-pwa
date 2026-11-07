/**
 * Tests e2e pour les candidatures (T4).
 * Couvre la création, la gestion par PM, la sécurité des profils, et l'atomicité de l'acceptation.
 */

import mongoose, { Types } from 'mongoose';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { POST as createOffer } from '@/app/api/offers/route';
import { POST as publishOffer } from '@/app/api/offers/[id]/publish/route';
import { POST as createApplication } from '@/app/api/offers/[id]/applications/route';
import { GET as listMyApplications } from '@/app/api/applications/me/route';
import { DELETE as withdrawApplication } from '@/app/api/applications/[id]/route';
import { GET as listOfferApplications } from '@/app/api/offers/[id]/applications/list/route';
import { PATCH as shortlistApplication } from '@/app/api/applications/[id]/shortlist/route';
import { PATCH as acceptApplication } from '@/app/api/applications/[id]/accept/route';
import { PATCH as rejectApplication } from '@/app/api/applications/[id]/reject/route';
import { GET as getProfile } from '@/app/api/profiles/[id]/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { User } from '@/models/User';
import { Session } from '@/models/Session';
import { ProfessionalProfile } from '@/models/ProfessionalProfile';
import { JobOffer } from '@/models/JobOffer';
import { Application } from '@/models/Application';
import { Skill, SkillCategory } from '@/models/Skill';
import { TeamAssignment } from '@/models/TeamAssignment';
import { TeamTimesheet } from '@/models/TeamTimesheet';
import { TeamUnavailability } from '@/models/TeamUnavailability';
import { storeToday, WEEK_DAYS, weekDayOf } from '@/lib/teams/attendance';
import { addDays, dayString, toDay } from '@/lib/teams/days';
import { weekStartOf } from '@/lib/teams/week';
import { Client, makeUser, PASSWORD } from './helpers';

/** "yyyy-mm-dd" n days from today: offer dates must be in the next 12 months (src/lib/offers/dates.ts). */
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const MON_TO_FRI = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
const inStoreDays = (n: number) => dayString(addDays(toDay(storeToday()), n));
/** n days after the first Monday after today. */
const mon = (n: number) => {
  let first = 1;
  while (weekDayOf(inStoreDays(first)) !== 'monday') first++;
  return inStoreDays(first + n);
};

async function loginAs(email: string) {
  const { POST: login } = await import('@/app/api/auth/login/route');
  const c = new Client();
  await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } });
  return c;
}

describe('Applications E2E', () => {
  beforeAll(async () => {
    await connectDb();
    await Promise.all([
      User.init(),
      Session.init(),
      ProfessionalProfile.init(),
      JobOffer.init(),
      Application.init(),
      Skill.init()
    ]);
  });

  afterAll(() => mongoose.disconnect());

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Session.deleteMany({}),
      ProfessionalProfile.deleteMany({}),
      JobOffer.deleteMany({}),
      Application.deleteMany({}),
      Skill.deleteMany({}),
      TeamAssignment.deleteMany({}),
      TeamTimesheet.deleteMany({}),
      TeamUnavailability.deleteMany({})
    ]);
    // Seed a skill
    await Skill.create({ name: 'Négociation', category: SkillCategory.VENTE });
  });

  describe('POST /api/offers/:id/applications - Create application', () => {
    it('allows eligible candidate to apply', async () => {
      // Create users
      const pm = await makeUser(Role.PROJECT_MANAGER, { hired: true });
      const sp = await makeUser(Role.SALES_PROMOTER, { hired: true, email: 'sp@test.dev' });
      
      // Create profile for SP
      await ProfessionalProfile.create({
        userId: sp._id,
        careerLevel: 'BEGINNER',
        city: 'Tunis',
        location: { type: 'Point', coordinates: [10.18, 36.8] },
        availability: { days: ['monday', 'tuesday', 'wednesday'], from: '09:00', to: '18:00' },
        skills: [],
      });

      // Login as PM and create offer
      const pmClient = await loginAs(pm.email);
      const offerRes = await pmClient.call(createOffer, 'POST', '/api/offers', {
        body: {
          title: 'Test Offer',
          description: 'Description',
          headcount: 2,
          city: 'Tunis',
          location: { type: 'Point', coordinates: [10.18, 36.8] },
          startDate: inDays(7),
          endDate: inDays(36),
          schedule: { days: ['monday', 'tuesday', 'wednesday'], from: '09:00', to: '17:00' },
          payCents: 15000,
          payUnit: 'DAY',
          minLevel: 'BEGINNER',
          requiredSkills: [],
        }
      });
      if (offerRes.status !== 201) {
        console.error('Offer creation failed:', offerRes.status, offerRes.body);
      }
      expect(offerRes.status).toBe(201);
      const offerId = offerRes.body.id;

      // Publish
      await pmClient.call(publishOffer, 'POST', `/api/offers/${offerId}/publish`, { params: { id: offerId } });

      // Apply as SP
      const spClient = await loginAs('sp@test.dev');
      const appRes = await spClient.call(createApplication, 'POST', `/api/offers/${offerId}/applications`, {
        params: { id: offerId },
        body: { message: 'I want this job' }
      });
      
      expect(appRes.status).toBe(201);
      expect(appRes.body.status).toBe('APPLIED');
      expect(appRes.body.score).toBeGreaterThan(0);
    });

    it('rejects application with wrong role (403 NOT_ELIGIBLE)', async () => {
      const pm1 = await makeUser(Role.PROJECT_MANAGER, { hired: true });
      const pm2 = await makeUser(Role.PROJECT_MANAGER, { hired: true, email: 'pm2@test.dev' });
      
      await ProfessionalProfile.create({
        userId: pm2._id,
        careerLevel: 'CONFIRMED',
        city: 'Tunis',
        availability: { days: ['monday'], from: '09:00', to: '18:00' },
        skills: [],
      });

      // PM1 creates offer targeting SP
      const pm1Client = await loginAs(pm1.email);
      const offerRes = await pm1Client.call(createOffer, 'POST', '/api/offers', {
        body: {
          title: 'SP Only',
          description: 'For SP',
          headcount: 1,
          city: 'Tunis',
          startDate: inDays(37),
          endDate: inDays(66),
          schedule: { days: ['monday'], from: '09:00', to: '17:00' },
          payCents: 10000,
          payUnit: 'DAY',
          minLevel: 'BEGINNER',
          requiredSkills: [],
        }
      });
      const offerId = offerRes.body.id;
      await pm1Client.call(publishOffer, 'POST', `/api/offers/${offerId}/publish`, { params: { id: offerId } });

      // PM2 tries to apply (wrong role)
      const pm2Client = await loginAs('pm2@test.dev');
      const appRes = await pm2Client.call(createApplication, 'POST', `/api/offers/${offerId}/applications`, {
        params: { id: offerId },
        body: { message: 'Want to apply' }
      });
      
      expect(appRes.status).toBe(403);
      expect(appRes.body.code).toBe('NOT_ELIGIBLE');
    });

    it('rejects application with level too low (403 NOT_ELIGIBLE)', async () => {
      const pm = await makeUser(Role.PROJECT_MANAGER, { hired: true });
      const sp = await makeUser(Role.SALES_PROMOTER, { hired: true, email: 'sp@test.dev' });
      
      await ProfessionalProfile.create({
        userId: sp._id,
        careerLevel: 'BEGINNER',
        city: 'Tunis',
        availability: { days: ['monday'], from: '09:00', to: '18:00' },
        skills: [],
      });

      // Create offer requiring SENIOR
      const pmClient = await loginAs(pm.email);
      const offerRes = await pmClient.call(createOffer, 'POST', '/api/offers', {
        body: {
          title: 'Senior Only',
          description: 'For seniors',
          headcount: 1,
          city: 'Tunis',
          startDate: inDays(67),
          endDate: inDays(96),
          schedule: { days: ['monday'], from: '09:00', to: '17:00' },
          payCents: 20000,
          payUnit: 'DAY',
          minLevel: 'SENIOR',
          requiredSkills: [],
        }
      });
      const offerId = offerRes.body.id;
      await pmClient.call(publishOffer, 'POST', `/api/offers/${offerId}/publish`, { params: { id: offerId } });

      // SP (BEGINNER) tries to apply
      const spClient = await loginAs('sp@test.dev');
      const appRes = await spClient.call(createApplication, 'POST', `/api/offers/${offerId}/applications`, {
        params: { id: offerId },
        body: { message: 'Want to apply' }
      });
      
      expect(appRes.status).toBe(403);
      expect(appRes.body.code).toBe('NOT_ELIGIBLE');
    });

    it('rejects duplicate application (409)', async () => {
      const pm = await makeUser(Role.PROJECT_MANAGER, { hired: true });
      const sp = await makeUser(Role.SALES_PROMOTER, { hired: true, email: 'sp@test.dev' });
      
      await ProfessionalProfile.create({
        userId: sp._id,
        careerLevel: 'BEGINNER',
        city: 'Tunis',
        availability: { days: ['monday'], from: '09:00', to: '18:00' },
        skills: [],
      });

      const pmClient = await loginAs(pm.email);
      const offerRes = await pmClient.call(createOffer, 'POST', '/api/offers', {
        body: {
          title: 'Test',
          description: 'Test',
          headcount: 1,
          city: 'Tunis',
          startDate: inDays(97),
          endDate: inDays(126),
          schedule: { days: ['monday'], from: '09:00', to: '17:00' },
          payCents: 10000,
          payUnit: 'DAY',
          minLevel: 'BEGINNER',
          requiredSkills: [],
        }
      });
      const offerId = offerRes.body.id;
      await pmClient.call(publishOffer, 'POST', `/api/offers/${offerId}/publish`, { params: { id: offerId } });

      const spClient = await loginAs('sp@test.dev');
      
      // First application succeeds
      const app1 = await spClient.call(createApplication, 'POST', `/api/offers/${offerId}/applications`, {
        params: { id: offerId },
        body: { message: 'First' }
      });
      expect(app1.status).toBe(201);

      // Second application fails with 409
      const app2 = await spClient.call(createApplication, 'POST', `/api/offers/${offerId}/applications`, {
        params: { id: offerId },
        body: { message: 'Second' }
      });
      expect(app2.status).toBe(409);
    });
  });

  describe('GET /api/applications/me - List own applications', () => {
    it('returns own applications only', async () => {
      const pm = await makeUser(Role.PROJECT_MANAGER, { hired: true });
      const sp1 = await makeUser(Role.SALES_PROMOTER, { hired: true, email: 'sp1@test.dev' });
      const sp2 = await makeUser(Role.SALES_PROMOTER, { hired: true, email: 'sp2@test.dev' });
      
      for (const sp of [sp1, sp2]) {
        await ProfessionalProfile.create({
          userId: sp._id,
          careerLevel: 'BEGINNER',
          city: 'Tunis',
          availability: { days: ['monday'], from: '09:00', to: '18:00' },
          skills: [],
        });
      }

      // Create and publish offer
      const pmClient = await loginAs(pm.email);
      const offerRes = await pmClient.call(createOffer, 'POST', '/api/offers', {
        body: {
          title: 'Test',
          description: 'Test',
          headcount: 2,
          city: 'Tunis',
          startDate: inDays(127),
          endDate: inDays(156),
          schedule: { days: ['monday'], from: '09:00', to: '17:00' },
          payCents: 10000,
          payUnit: 'DAY',
          minLevel: 'BEGINNER',
          requiredSkills: [],
        }
      });
      const offerId = offerRes.body.id;
      await pmClient.call(publishOffer, 'POST', `/api/offers/${offerId}/publish`, { params: { id: offerId } });

      // Both apply
      for (const email of ['sp1@test.dev', 'sp2@test.dev']) {
        const c = await loginAs(email);
        await c.call(createApplication, 'POST', `/api/offers/${offerId}/applications`, {
          params: { id: offerId },
          body: { message: 'Apply' }
        });
      }

      // SP1 should see only their application
      const sp1Client = await loginAs('sp1@test.dev');
      const listRes = await sp1Client.call(listMyApplications, 'GET', '/api/applications/me');
      expect(listRes.status).toBe(200);
      expect(listRes.body.items).toHaveLength(1);
      expect(listRes.body.items[0].offer.title).toBe('Test');
    });
  });

  describe('Atomic acceptance', () => {
    it('accepts exactly N applications on N-position offer under concurrency', async () => {
      const pm = await makeUser(Role.PROJECT_MANAGER, { hired: true });
      const headcount = 2;
      const applicantCount = 5;
      
      // Create applicants
      const applicants = [];
      for (let i = 0; i < applicantCount; i++) {
        const sp = await makeUser(Role.SALES_PROMOTER, { hired: true, email: `sp${i}@test.dev` });
        await ProfessionalProfile.create({
          userId: sp._id,
          careerLevel: 'BEGINNER',
          city: 'Tunis',
          availability: { days: ['monday'], from: '09:00', to: '18:00' },
          skills: [],
        });
        applicants.push(sp);
      }

      // Create offer with 2 positions
      const pmClient = await loginAs(pm.email);
      const offerRes = await pmClient.call(createOffer, 'POST', '/api/offers', {
        body: {
          title: 'Concurrent Test',
          description: 'Test atomicity',
          headcount,
          city: 'Tunis',
          startDate: inDays(157),
          endDate: inDays(186),
          schedule: { days: ['monday'], from: '09:00', to: '17:00' },
          payCents: 10000,
          payUnit: 'DAY',
          minLevel: 'BEGINNER',
          requiredSkills: [],
        }
      });
      const offerId = offerRes.body.id;
      await pmClient.call(publishOffer, 'POST', `/api/offers/${offerId}/publish`, { params: { id: offerId } });

      // All apply
      const applicationIds = [];
      for (let i = 0; i < applicantCount; i++) {
        const c = await loginAs(`sp${i}@test.dev`);
        const appRes = await c.call(createApplication, 'POST', `/api/offers/${offerId}/applications`, {
          params: { id: offerId },
          body: { message: 'Apply' }
        });
        applicationIds.push(appRes.body.id);
      }

      // Try to accept all concurrently
      const acceptPromises = applicationIds.map(id =>
        pmClient.call(acceptApplication, 'PATCH', `/api/applications/${id}/accept`, { params: { id } })
      );
      const results = await Promise.all(acceptPromises);

      // Count successes (accepting updates an application: 200)
      const accepted = results.filter(r => r.status === 200).length;
      const conflicts = results.filter(r => r.status === 409).length;

      expect(accepted).toBe(headcount);
      expect(conflicts).toBe(applicantCount - headcount);

      // Verify offer status
      const offer = await JobOffer.findById(offerId);
      expect(offer!.filledCount).toBe(headcount);
      expect(offer!.status).toBe('FILLED');
    });
  });

  describe('Accepting a promoter already booked on part of the offer', () => {
    it('accepts them and adds them to the team on the free days only', async () => {
      const pm = await makeUser(Role.PROJECT_MANAGER, { hired: true });
      const sp = await makeUser(Role.SALES_PROMOTER, { hired: true, email: 'busy@test.dev' });
      await ProfessionalProfile.create({ userId: sp._id, careerLevel: 'BEGINNER', city: 'Tunis', skills: [] });
      const pmClient = await loginAs(pm.email);
      const offerId = (
        await pmClient.call(createOffer, 'POST', '/api/offers', {
          body: { title: 'Busy promoter', description: 'Partial clash', headcount: 2, city: 'Tunis', startDate: inDays(10), endDate: inDays(16), schedule: { days: WEEK_DAYS, from: '09:00', to: '17:00' }, payCents: 10000, payUnit: 'DAY', minLevel: 'BEGINNER', requiredSkills: [] },
        })
      ).body.id;
      await pmClient.call(publishOffer, 'POST', `/api/offers/${offerId}/publish`, { params: { id: offerId } });
      // Already booked on the offer's first day, in another store
      await TeamAssignment.create({ projectManagerId: pm._id, promoterId: sp._id, startsAt: new Date(`${inDays(10)}T00:00:00Z`), endsAt: new Date(`${inDays(10)}T00:00:00Z`), storeName: 'Carrefour Soukra', createdBy: pm._id });

      const spClient = await loginAs('busy@test.dev');
      const applied = await spClient.call(createApplication, 'POST', `/api/offers/${offerId}/applications`, { params: { id: offerId }, body: { message: 'Apply' } });
      expect(applied.status).toBe(201);
      const id = applied.body.id;

      const res = await pmClient.call(acceptApplication, 'PATCH', `/api/applications/${id}/accept`, { params: { id } });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ACCEPTED');
      expect(res.body.assignment).toEqual({ periods: [{ startsAt: inDays(11), endsAt: inDays(16) }], busy: [{ startsAt: inDays(10), endsAt: inDays(10) }] });
      expect((await JobOffer.findById(offerId).lean())!.filledCount).toBe(1);
      expect(await TeamAssignment.countDocuments({ promoterId: sp._id, cancelledAt: null })).toBe(2);
    });
  });

  describe('Staffing a promoter from the offer when accepting', () => {
    const campaignId = new Types.ObjectId();

    /** A published Monday to Friday offer over two weeks, tied to a campaign, with one promoter's application. */
    async function applied(extra: Record<string, unknown> = {}) {
      const pm = await makeUser(Role.PROJECT_MANAGER, { hired: true });
      const sp = await makeUser(Role.SALES_PROMOTER, { hired: true, email: 'staffed@test.dev' });
      await ProfessionalProfile.create({ userId: sp._id, careerLevel: 'BEGINNER', city: 'Tunis', skills: [] });
      const pmClient = await loginAs(pm.email);
      const offerId = (
        await pmClient.call(createOffer, 'POST', '/api/offers', {
          body: { title: 'Week tasting', description: 'Monday to Friday', headcount: 2, city: 'Tunis', startDate: mon(0), endDate: mon(13), schedule: { days: MON_TO_FRI, from: '10:00', to: '18:00' }, payCents: 10000, payUnit: 'DAY', minLevel: 'BEGINNER', requiredSkills: [], campaignId: String(campaignId), ...extra },
        })
      ).body.id;
      await pmClient.call(publishOffer, 'POST', `/api/offers/${offerId}/publish`, { params: { id: offerId } });
      const spClient = await loginAs('staffed@test.dev');
      const id = (await spClient.call(createApplication, 'POST', `/api/offers/${offerId}/applications`, { params: { id: offerId }, body: { message: 'Apply' } })).body.id;
      const accept = () => pmClient.call(acceptApplication, 'PATCH', `/api/applications/${id}/accept`, { params: { id } });
      return { pm, sp, offerId, id, accept };
    }

    it("follows the offer's work days and hours and ties the mission to the offer and its campaign", async () => {
      const { sp, offerId, accept } = await applied();
      const res = await accept();
      expect(res.status).toBe(200);
      // The last weekend of the offer is left out, the weekend in the middle is a day off of the mission.
      expect(res.body.assignment).toEqual({ periods: [{ startsAt: mon(0), endsAt: mon(11) }], busy: [] });
      const [mission, ...others] = await TeamAssignment.find({ promoterId: sp._id }).lean();
      expect(others).toEqual([]);
      expect(mission.workDays).toEqual(MON_TO_FRI);
      expect(mission.shift).toMatchObject({ from: '10:00', to: '18:00' });
      expect(String(mission.offerId)).toBe(offerId);
      expect(String(mission.campaignId)).toBe(String(campaignId));
      // An offer without a store gives a mission without one ("No store given", not on the Team map).
      expect(mission.storeName).toBeUndefined();
      expect(mission.location).toBeUndefined();
    });

    it("puts the promoter in the offer's store, with its pin on the Team map", async () => {
      const store = { name: 'Carrefour La Marsa', location: { lat: 36.8782, lng: 10.3247 } };
      const { sp, accept } = await applied({ store });
      expect((await accept()).status).toBe(200);
      const [mission] = await TeamAssignment.find({ promoterId: sp._id }).lean();
      expect(mission.storeName).toBe(store.name);
      expect(mission.location).toEqual(store.location);
    });

    it('accepts a promoter who cannot work on some days and leaves those days out', async () => {
      const { sp, accept } = await applied();
      await TeamUnavailability.create({ promoterId: sp._id, startsAt: toDay(mon(2)), endsAt: toDay(mon(2)) });
      const res = await accept();
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ACCEPTED');
      expect(res.body.assignment).toEqual({ periods: [{ startsAt: mon(0), endsAt: mon(1) }, { startsAt: mon(3), endsAt: mon(11) }], busy: [{ startsAt: mon(2), endsAt: mon(2) }] });
    });

    it('leaves nothing behind when a mission cannot be made: no mission, no position taken, still applied', async () => {
      const { pm, sp, offerId, id, accept } = await applied();
      // Week 1 can be staffed, the hours of week 2 are already approved: its mission is refused.
      await TeamUnavailability.create({ promoterId: sp._id, startsAt: toDay(mon(5)), endsAt: toDay(mon(6)) });
      await TeamTimesheet.create({ projectManagerId: pm._id, promoterId: sp._id, week: toDay(weekStartOf(mon(7))), totalMin: 0, days: [], approvedAt: new Date() });
      const res = await accept();
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('WEEK_APPROVED');
      expect(await TeamAssignment.countDocuments({ promoterId: sp._id })).toBe(0);
      expect((await JobOffer.findById(offerId).lean())!.filledCount).toBe(0);
      expect((await Application.findById(id).lean())!.status).toBe('APPLIED');
    });

    it('still says the offer is closed, and makes no mission', async () => {
      const { sp, offerId, accept } = await applied();
      await JobOffer.updateOne({ _id: offerId }, { status: 'CLOSED' });
      const res = await accept();
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('OFFER_NOT_OPEN');
      expect(await TeamAssignment.countDocuments({ promoterId: sp._id })).toBe(0);
    });
  });
});
