import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as createOffer, GET as listOffers } from '@/app/api/offers/route';
import { DELETE as deleteOffer, GET as getOffer, PATCH as patchOffer } from '@/app/api/offers/[id]/route';
import { POST as publishOffer } from '@/app/api/offers/[id]/publish/route';
import { POST as closeOffer } from '@/app/api/offers/[id]/close/route';
import { GET as listOpenOffers } from '@/app/api/offers/open/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { on } from '@/lib/events/bus';
import { JobOffer, OfferPayUnit, OfferStatus } from '@/models/JobOffer';
import { ProfessionalProfile } from '@/models/ProfessionalProfile';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { Skill, SkillCategory } from '@/models/Skill';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

const email = (role: Role, suffix: string) => `${role.toLowerCase()}-${suffix}@offers.test`;

async function loginAs(address: string) {
  const client = new Client();
  const response = await client.call(login, 'POST', '/api/auth/login', { body: { email: address, password: PASSWORD } });
  return { client, response };
}

/** "yyyy-mm-dd" n days from today: offer dates must be in the next 12 months (src/lib/offers/dates.ts). */
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const baseOffer = (skillId: string) => ({
  title: 'Animation en magasin',
  description: 'Présenter une gamme et remonter les observations terrain.',
  headcount: 2,
  city: 'Tunis',
  startDate: `${inDays(7)}T09:00:00.000Z`,
  endDate: `${inDays(9)}T18:00:00.000Z`,
  schedule: { days: ['MONDAY', 'TUESDAY'], from: '09:00', to: '18:00' },
  payCents: 15000,
  payUnit: OfferPayUnit.DAY,
  requiredSkills: [skillId],
  minLevel: 'BEGINNER',
});

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), Skill.init(), ProfessionalProfile.init(), JobOffer.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Session.deleteMany({}),
    Skill.deleteMany({}),
    ProfessionalProfile.deleteMany({}),
    JobOffer.deleteMany({}),
    RateLimit.deleteMany({}),
  ]);
  await Skill.create({ name: 'Négociation', category: SkillCategory.VENTE });
});

describe('job offers', () => {
  it('PM creates for sales promoters, derives targetRole and publishes once', async () => {
    const pm = await makeUser(Role.PROJECT_MANAGER, { email: email(Role.PROJECT_MANAGER, 'publisher'), hired: true });
    const client = (await loginAs(pm.email)).client;
    const skill = await Skill.findOne().lean();
    const publishedEvents: unknown[] = [];
    const removeListener = on('job.published', (payload) => publishedEvents.push(payload));
    const created = await client.call(createOffer, 'POST', '/api/offers', { body: baseOffer(String(skill!._id)) });

    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ status: OfferStatus.DRAFT, targetRole: Role.SALES_PROMOTER, ownerId: String(pm._id) });
    expect((await client.call(createOffer, 'POST', '/api/offers', { body: { ...baseOffer(String(skill!._id)), targetRole: Role.PROJECT_MANAGER } })).status).toBe(400);

    const id = created.body.id as string;
    const published = await client.call(publishOffer, 'POST', `/api/offers/${id}/publish`, { params: { id } });
    expect(published.status).toBe(200);
    expect(published.body.status).toBe(OfferStatus.OPEN);
    expect(publishedEvents).toHaveLength(1);
    removeListener();
    expect((await client.call(publishOffer, 'POST', `/api/offers/${id}/publish`, { params: { id } })).status).toBe(409);
    expect((await client.call(closeOffer, 'POST', `/api/offers/${id}/close`, { params: { id } })).body.status).toBe(OfferStatus.CLOSED);
  });

  it('HR creates offers for project managers and validates dates and active skills', async () => {
    const hr = await makeUser(Role.HR_MANAGER, { email: email(Role.HR_MANAGER, 'publisher'), hired: true });
    const client = (await loginAs(hr.email)).client;
    const skill = await Skill.findOne().lean();
    const created = await client.call(createOffer, 'POST', '/api/offers', { body: baseOffer(String(skill!._id)) });
    expect(created.status).toBe(201);
    expect(created.body.targetRole).toBe(Role.PROJECT_MANAGER);
    const invalidDates = await client.call(createOffer, 'POST', '/api/offers', {
      body: { ...baseOffer(String(skill!._id)), endDate: `${inDays(6)}T00:00:00.000Z` },
    });
    expect(invalidDates.status).toBe(400);
    expect(invalidDates.body.message).toContain('endDate: endBeforeStart');
    // Start in the past, start more than a year ahead (a 2062-style typo), period longer than a year.
    for (const [dates, issue] of [
      [{ startDate: inDays(-1), endDate: inDays(2) }, 'startDate: startPast'],
      [{ startDate: inDays(400), endDate: inDays(401) }, 'startDate: startTooFar'],
      [{ startDate: inDays(1), endDate: inDays(400) }, 'endDate: tooLong'],
    ] as const) {
      const refused = await client.call(createOffer, 'POST', '/api/offers', { body: { ...baseOffer(String(skill!._id)), ...dates } });
      expect(refused.status).toBe(400);
      expect(refused.body.message).toContain(issue);
    }
    const unknownSkill = await client.call(createOffer, 'POST', '/api/offers', { body: { ...baseOffer(String(skill!._id)), requiredSkills: ['0123456789abcdef01234567'] } });
    expect(unknownSkill.status).toBe(400);
  });

  it('blocks SP publication and unhired PM business access', async () => {
    const sp = await makeUser(Role.SALES_PROMOTER, { email: email(Role.SALES_PROMOTER, 'blocked'), hired: true });
    const spClient = (await loginAs(sp.email)).client;
    const skill = await Skill.findOne().lean();
    expect((await spClient.call(createOffer, 'POST', '/api/offers', { body: baseOffer(String(skill!._id)) })).status).toBe(403);

    const applicant = await makeUser(Role.PROJECT_MANAGER, { email: email(Role.PROJECT_MANAGER, 'applicant') });
    const applicantClient = (await loginAs(applicant.email)).client;
    const blocked = await applicantClient.call(createOffer, 'POST', '/api/offers', { body: baseOffer(String(skill!._id)) });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('NOT_HIRED');
  });

  it('keeps offers scoped to the owner for detail and edits', async () => {
    const skill = await Skill.findOne().lean();
    const owner = await makeUser(Role.PROJECT_MANAGER, { email: email(Role.PROJECT_MANAGER, 'owner'), hired: true });
    const other = await makeUser(Role.PROJECT_MANAGER, { email: email(Role.PROJECT_MANAGER, 'other'), hired: true });
    const ownerClient = (await loginAs(owner.email)).client;
    const otherClient = (await loginAs(other.email)).client;
    const created = await ownerClient.call(createOffer, 'POST', '/api/offers', { body: baseOffer(String(skill!._id)) });
    const id = created.body.id as string;

    expect((await otherClient.call(getOffer, 'GET', `/api/offers/${id}`, { params: { id } })).status).toBe(404);
    expect((await otherClient.call(patchOffer, 'PATCH', `/api/offers/${id}`, { params: { id }, body: { title: 'Intrusion' } })).status).toBe(404);
    expect((await ownerClient.call(patchOffer, 'PATCH', `/api/offers/${id}`, { params: { id }, body: { title: 'Titre modifié' } })).body.title).toBe('Titre modifié');
  });

  it('filters open offers by target role and bounds pagination', async () => {
    const skill = await Skill.findOne().lean();
    const pm = await makeUser(Role.PROJECT_MANAGER, { email: email(Role.PROJECT_MANAGER, 'open'), hired: true });
    const hr = await makeUser(Role.HR_MANAGER, { email: email(Role.HR_MANAGER, 'open'), hired: true });
    const pmClient = (await loginAs(pm.email)).client;
    const hrClient = (await loginAs(hr.email)).client;
    const pmDraft = await hrClient.call(createOffer, 'POST', '/api/offers', { body: baseOffer(String(skill!._id)) });
    const spDraft = await pmClient.call(createOffer, 'POST', '/api/offers', { body: { ...baseOffer(String(skill!._id)), title: 'Offre agents' } });
    await hrClient.call(publishOffer, 'POST', `/api/offers/${pmDraft.body.id}/publish`, { params: { id: pmDraft.body.id } });
    await pmClient.call(publishOffer, 'POST', `/api/offers/${spDraft.body.id}/publish`, { params: { id: spDraft.body.id } });

    const admin = await makeUser(Role.ADMIN, { email: email(Role.ADMIN, 'open') });
    const adminClient = (await loginAs(admin.email)).client;
    expect((await adminClient.call(listOffers, 'GET', '/api/offers')).body.items).toHaveLength(2);

    const sales = await makeUser(Role.SALES_PROMOTER, { email: email(Role.SALES_PROMOTER, 'open'), hired: true });
    const salesClient = (await loginAs(sales.email)).client;
    const salesOffers = await salesClient.call(listOpenOffers, 'GET', '/api/offers/open');
    expect(salesOffers.status).toBe(200);
    expect(salesOffers.body.items.every((offer: { targetRole: string }) => offer.targetRole === Role.SALES_PROMOTER)).toBe(true);
    const pmOffers = await pmClient.call(listOpenOffers, 'GET', '/api/offers/open');
    expect(pmOffers.status).toBe(200);
    expect(pmOffers.body.items.every((offer: { targetRole: string }) => offer.targetRole === Role.PROJECT_MANAGER)).toBe(true);
    expect(pmOffers.body.items.some((offer: { id: string }) => offer.id === pmDraft.body.id)).toBe(true);
    expect((await pmClient.call(listOffers, 'GET', '/api/offers?limit=101')).status).toBe(400);
  });

  it('lists the newest offers first, page after page', async () => {
    const skill = await Skill.findOne().lean();
    const pm = await makeUser(Role.PROJECT_MANAGER, { email: email(Role.PROJECT_MANAGER, 'order'), hired: true });
    const pmClient = (await loginAs(pm.email)).client;
    const ids: string[] = [];
    for (const title of ['Offre 1', 'Offre 2', 'Offre 3']) {
      const draft = await pmClient.call(createOffer, 'POST', '/api/offers', { body: { ...baseOffer(String(skill!._id)), title } });
      await pmClient.call(publishOffer, 'POST', `/api/offers/${draft.body.id}/publish`, { params: { id: draft.body.id } });
      ids.push(draft.body.id);
    }
    const sales = await makeUser(Role.SALES_PROMOTER, { email: email(Role.SALES_PROMOTER, 'order'), hired: true });
    const salesClient = (await loginAs(sales.email)).client;

    const first = await salesClient.call(listOpenOffers, 'GET', '/api/offers/open?limit=2');
    expect(first.body.items.map((o: { title: string }) => o.title)).toEqual(['Offre 3', 'Offre 2']);
    const next = await salesClient.call(listOpenOffers, 'GET', `/api/offers/open?limit=2&cursor=${first.body.nextCursor}`);
    expect(next.body.items.map((o: { title: string }) => o.title)).toEqual(['Offre 1']);
    expect(next.body.nextCursor).toBeNull();
    // The project manager's own list goes the same way.
    expect((await pmClient.call(listOffers, 'GET', '/api/offers')).body.items.map((o: { id: string }) => o.id)).toEqual([...ids].reverse());
  });

  it('lets the HR owner edit an open project manager offer', async () => {
    const skill = await Skill.findOne().lean();
    const hr = await makeUser(Role.HR_MANAGER, { email: email(Role.HR_MANAGER, 'edit-open'), hired: true });
    const client = (await loginAs(hr.email)).client;
    const created = await client.call(createOffer, 'POST', '/api/offers', { body: baseOffer(String(skill!._id)) });
    const id = created.body.id as string;

    await client.call(publishOffer, 'POST', `/api/offers/${id}/publish`, { params: { id } });
    const updated = await client.call(patchOffer, 'PATCH', `/api/offers/${id}`, { params: { id }, body: { title: 'Chef de projet - Tunis' } });

    expect(updated.status).toBe(200);
    expect(updated.body.title).toBe('Chef de projet - Tunis');
    expect(updated.body.status).toBe(OfferStatus.OPEN);
  });

  it('lets the owner delete a draft, never a published offer, and nobody else', async () => {
    const pm = await makeUser(Role.PROJECT_MANAGER, { email: email(Role.PROJECT_MANAGER, '-del'), hired: true });
    const client = (await loginAs(pm.email)).client;
    const skill = await Skill.findOne().lean();
    const draft = (await client.call(createOffer, 'POST', '/api/offers', { body: baseOffer(String(skill!._id)) })).body.id as string;
    const published = (await client.call(createOffer, 'POST', '/api/offers', { body: baseOffer(String(skill!._id)) })).body.id as string;
    await client.call(publishOffer, 'POST', `/api/offers/${published}/publish`, { params: { id: published } });

    const other = await makeUser(Role.PROJECT_MANAGER, { email: email(Role.PROJECT_MANAGER, '-del2'), hired: true });
    const otherClient = (await loginAs(other.email)).client;
    expect((await otherClient.call(deleteOffer, 'DELETE', `/api/offers/${draft}`, { params: { id: draft } })).status).toBe(404);

    const refused = await client.call(deleteOffer, 'DELETE', `/api/offers/${published}`, { params: { id: published } });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('NOT_DRAFT');

    expect((await client.call(deleteOffer, 'DELETE', `/api/offers/${draft}`, { params: { id: draft } })).status).toBe(204);
    expect(await JobOffer.findById(draft).lean()).toBeNull();
    expect((await client.call(deleteOffer, 'DELETE', `/api/offers/${draft}`, { params: { id: draft } })).status).toBe(404);
  });

  it('gives an offer for promoters a store, which can be changed or removed while it is a draft; never an HR offer', async () => {
    const store = { name: 'Carrefour La Marsa', location: { lat: 36.8782, lng: 10.3247 } };
    const pm = await makeUser(Role.PROJECT_MANAGER, { email: email(Role.PROJECT_MANAGER, 'store'), hired: true });
    const client = (await loginAs(pm.email)).client;
    const skill = String((await Skill.findOne().lean())!._id);

    const created = await client.call(createOffer, 'POST', '/api/offers', { body: { ...baseOffer(skill), store } });
    expect(created.status).toBe(201);
    expect(created.body.store).toEqual(store);
    // The store is not the offer's position: matching keeps using `location` only.
    expect(created.body.location).toBeNull();
    const id = created.body.id as string;
    expect((await client.call(getOffer, 'GET', `/api/offers/${id}`, { params: { id } })).body.store).toEqual(store);

    const moved = { name: 'Géant Tunis City', location: { lat: 36.8424, lng: 10.1286 } };
    expect((await client.call(patchOffer, 'PATCH', `/api/offers/${id}`, { params: { id }, body: { store: moved } })).body.store).toEqual(moved);
    expect((await client.call(patchOffer, 'PATCH', `/api/offers/${id}`, { params: { id }, body: { store: null } })).body.store).toBeNull();
    expect((await client.call(createOffer, 'POST', '/api/offers', { body: baseOffer(skill) })).body.store).toBeNull();

    for (const bad of [{ name: '', location: store.location }, { name: 'X', location: { lat: 95, lng: 10 } }, { name: 'X' }]) {
      expect((await client.call(createOffer, 'POST', '/api/offers', { body: { ...baseOffer(skill), store: bad } })).status).toBe(400);
    }

    const hr = await makeUser(Role.HR_MANAGER, { email: email(Role.HR_MANAGER, 'store'), hired: true });
    const hrClient = (await loginAs(hr.email)).client;
    const refused = await hrClient.call(createOffer, 'POST', '/api/offers', { body: { ...baseOffer(skill), store } });
    expect(refused.status).toBe(400);
    expect(refused.body.message).toContain('store');
  });
});
