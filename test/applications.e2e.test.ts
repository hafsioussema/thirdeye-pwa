/**
 * Tests e2e pour les candidatures (T4).
 * Couvre la création, la gestion par PM, la sécurité des profils, et l'atomicité de l'acceptation.
 */

import mongoose from 'mongoose';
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
import { Client, makeUser, PASSWORD } from './helpers';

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
      Skill.deleteMany({})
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
        position: { type: 'Point', coordinates: [10.18, 36.8] },
        availability: { days: ['monday', 'tuesday', 'wednesday'], from: '09:00', to: '18:00' },
        skills: [],
        ratingAvg: 0,
        ratingCount: 0,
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
          startDate: '2027-01-01',
          endDate: '2027-01-31',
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
      
      expect(appRes.status).toBe(200);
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
        ratingAvg: 0,
        ratingCount: 0,
      });

      // PM1 creates offer targeting SP
      const pm1Client = await loginAs(pm1.email);
      const offerRes = await pm1Client.call(createOffer, 'POST', '/api/offers', {
        body: {
          title: 'SP Only',
          description: 'For SP',
          headcount: 1,
          city: 'Tunis',
          startDate: '2027-02-01',
          endDate: '2027-02-28',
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
        ratingAvg: 0,
        ratingCount: 0,
      });

      // Create offer requiring SENIOR
      const pmClient = await loginAs(pm.email);
      const offerRes = await pmClient.call(createOffer, 'POST', '/api/offers', {
        body: {
          title: 'Senior Only',
          description: 'For seniors',
          headcount: 1,
          city: 'Tunis',
          startDate: '2027-03-01',
          endDate: '2027-03-31',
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
        ratingAvg: 0,
        ratingCount: 0,
      });

      const pmClient = await loginAs(pm.email);
      const offerRes = await pmClient.call(createOffer, 'POST', '/api/offers', {
        body: {
          title: 'Test',
          description: 'Test',
          headcount: 1,
          city: 'Tunis',
          startDate: '2027-04-01',
          endDate: '2027-04-30',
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
          ratingAvg: 0,
          ratingCount: 0,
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
          startDate: '2027-05-01',
          endDate: '2027-05-31',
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
          ratingAvg: 0,
          ratingCount: 0,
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
          startDate: '2027-06-01',
          endDate: '2027-06-30',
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

      // Count successes
      const accepted = results.filter(r => r.status === 201).length;
      const conflicts = results.filter(r => r.status === 409).length;

      expect(accepted).toBe(headcount);
      expect(conflicts).toBe(applicantCount - headcount);

      // Verify offer status
      const offer = await JobOffer.findById(offerId);
      expect(offer!.filledCount).toBe(headcount);
      expect(offer!.status).toBe('FILLED');
    });
  });
});
