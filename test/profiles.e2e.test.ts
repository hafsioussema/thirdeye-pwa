import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GET as getCv } from '@/app/api/cv/[token]/route';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as register } from '@/app/api/auth/register/route';
import { GET as listProfiles } from '@/app/api/profiles/route';
import { GET as getProfile, } from '@/app/api/profiles/[id]/route';
import { GET as getOwnProfile, PATCH as patchOwnProfile } from '@/app/api/profiles/me/route';
import { DELETE as disableShare, POST as enableShare } from '@/app/api/profiles/me/share/route';
import { PATCH as patchLegacyProfile } from '@/app/api/users/me/profile/route';
import { GET as listSkillsRoute } from '@/app/api/skills/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { ProfessionalProfile } from '@/models/ProfessionalProfile';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { Skill, SkillCategory } from '@/models/Skill';
import { TeamAssignment } from '@/models/TeamAssignment';
import { User } from '@/models/User';
import { isProfileComplete } from '@/lib/profiles/service';
import { Client, makeUser, PASSWORD } from './helpers';

const email = (role: Role, suffix = '') => `${role.toLowerCase()}${suffix}@profiles.test`;

async function loginAs(address: string) {
  const client = new Client();
  const response = await client.call(login, 'POST', '/api/auth/login', { body: { email: address, password: PASSWORD } });
  return { client, response };
}

async function registerAs(role: Role, suffix = '') {
  const client = new Client();
  const response = await client.call(register, 'POST', '/api/auth/register', {
    body: { email: email(role, suffix), name: role, password: PASSWORD, role },
  });
  return { client, response };
}

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), Skill.init(), ProfessionalProfile.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([TeamAssignment.deleteMany({}), User.deleteMany({}), Session.deleteMany({}), Skill.deleteMany({}), ProfessionalProfile.deleteMany({}), RateLimit.deleteMany({})]);
  await Skill.create([
    { name: 'Négociation', category: SkillCategory.VENTE },
    { name: 'Merchandising', category: SkillCategory.TERRAIN },
  ]);
});

describe('professional profiles', () => {
  it('a new sales promoter must fill phone, city, bio and a skill before their space opens', async () => {
    const { client, response } = await registerAs(Role.SALES_PROMOTER, '-onboarding');
    const id = response.body.user.id as string;
    expect(await isProfileComplete(id)).toBe(false);

    const skill = await Skill.findOne().lean();
    const partial = { phone: '+216 98 123 456', city: 'Tunis, Carthage', skillIds: [String(skill!._id)] };
    expect((await client.call(patchOwnProfile, 'PATCH', '/api/profiles/me', { body: partial })).status).toBe(200);
    expect(await isProfileComplete(id)).toBe(false); // no bio yet

    const bio = { bio: 'Agent terrain avec trois ans en grande distribution.' };
    expect((await client.call(patchOwnProfile, 'PATCH', '/api/profiles/me', { body: bio })).status).toBe(200);
    expect(await isProfileComplete(id)).toBe(true);
  });

  it('allows an applicant to edit the new profile and keeps the legacy route compatible', async () => {
    const { client } = await registerAs(Role.PROJECT_MANAGER, '-self');
    const skill = await Skill.findOne({ name: 'Négociation' }).lean();

    expect((await client.call(getOwnProfile, 'GET', '/api/profiles/me')).status).toBe(200);
    const updated = await client.call(patchOwnProfile, 'PATCH', '/api/profiles/me', {
      body: { headline: 'Chef de projet terrain', skillIds: [String(skill!._id)] },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.skills).toEqual([{ id: String(skill!._id), name: 'Négociation', category: 'VENTE' }]);

    const legacy = await client.call(patchLegacyProfile, 'PATCH', '/api/users/me/profile', {
      body: { skills: ['nÉGOCIATION'], phone: '+216 20 000 000', bio: 'Bio' },
    });
    expect(legacy.status).toBe(200);
    expect(legacy.body.skills).toEqual(['Négociation']);
    expect(legacy.body.phone).toBe('+216 20 000 000');
    expect((await client.call(getOwnProfile, 'GET', '/api/profiles/me')).body.phone).toBe('+216 20 000 000');
  });

  it('rejects inactive or unknown skills and server-owned fields', async () => {
    const { client } = await registerAs(Role.PROJECT_MANAGER, '-validation');
    const invalidSkills = await client.call(patchOwnProfile, 'PATCH', '/api/profiles/me', { body: { skillIds: ['not-an-id'] } });
    expect(invalidSkills.status).toBe(400);
    expect(invalidSkills.body.code).toBe('UNKNOWN_SKILLS');
    for (const field of [{ stats: {} }, { careerLevel: 'SENIOR' }, { userId: 'x' }, { shareToken: 'x' }]) {
      expect((await client.call(patchOwnProfile, 'PATCH', '/api/profiles/me', { body: field })).status).toBe(400);
    }
  });

  it('lets authenticated applicants read active skills, but not anonymous callers', async () => {
    await Skill.create({ name: 'Archive', category: SkillCategory.GESTION, isActive: false });
    expect((await new Client().call(listSkillsRoute, 'GET', '/api/skills')).status).toBe(401);

    const applicant = await registerAs(Role.PROJECT_MANAGER, '-skills');
    const response = await applicant.client.call(listSkillsRoute, 'GET', '/api/skills');
    expect(response.status).toBe(200);
    expect(response.body.every((skill: { isActive?: boolean }) => skill.isActive === undefined)).toBe(true);
    expect(response.body.some((skill: { name: string }) => skill.name === 'Archive')).toBe(false);
  });

  it('limits profile reads to HR and ADMIN and reveals contact to them', async () => {
    const target = await makeUser(Role.PROJECT_MANAGER, { email: email(Role.PROJECT_MANAGER, '-target'), hired: true });
    const targetClient = (await loginAs(target.email)).client;
    await targetClient.call(patchOwnProfile, 'PATCH', '/api/profiles/me', { body: { phone: '+216 20 000 001' } });
    const hr = await makeUser(Role.HR_MANAGER, { email: email(Role.HR_MANAGER, '-reader') });
    const admin = await makeUser(Role.ADMIN, { email: email(Role.ADMIN, '-reader') });

    for (const reader of [hr, admin]) {
      const client = (await loginAs(reader.email)).client;
      const profile = await client.call(getProfile, 'GET', `/api/profiles/${target._id}`, { params: { id: String(target._id) } });
      expect(profile.status).toBe(200);
      expect(profile.body).toMatchObject({ email: target.email, phone: '+216 20 000 001' });
      expect((await client.call(listProfiles, 'GET', '/api/profiles')).status).toBe(200);
    }
  });

  it('rejects SP and COMPANY from profile reads, and an unhired PM with NOT_HIRED', async () => {
    const target = await makeUser(Role.SALES_PROMOTER, { email: email(Role.SALES_PROMOTER, '-target'), hired: true });
    for (const role of [Role.SALES_PROMOTER, Role.COMPANY]) {
      const actor = await makeUser(role, { email: email(role, `-hired-${Math.random()}`), hired: true });
      const client = (await loginAs(actor.email)).client;
      const detail = await client.call(getProfile, 'GET', `/api/profiles/${target._id}`, { params: { id: String(target._id) } });
      const list = await client.call(listProfiles, 'GET', '/api/profiles');
      expect(detail.status).toBe(403);
      expect(detail.body.code).toBeUndefined();
      expect(list.status).toBe(403);
      expect(list.body.code).toBeUndefined();
    }
    const applicant = await makeUser(Role.PROJECT_MANAGER, { email: email(Role.PROJECT_MANAGER, '-applicant') });
    const blocked = await (await loginAs(applicant.email)).client.call(getProfile, 'GET', `/api/profiles/${target._id}`, { params: { id: String(target._id) } });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('NOT_HIRED');
  });

  it('lets a PM check any active promoter before adding them, with contact only once on their team', async () => {
    const pm = await makeUser(Role.PROJECT_MANAGER, { email: email(Role.PROJECT_MANAGER, '-team'), hired: true });
    const promoter = await makeUser(Role.SALES_PROMOTER, { email: email(Role.SALES_PROMOTER, '-free'), hired: true });
    const gone = await makeUser(Role.SALES_PROMOTER, { email: email(Role.SALES_PROMOTER, '-gone'), hired: true });
    await User.updateOne({ _id: gone._id }, { $set: { isActive: false } });
    const client = (await loginAs(pm.email)).client;
    const read = (id: unknown) => client.call(getProfile, 'GET', `/api/profiles/${id}`, { params: { id: String(id) } });

    const before = await read(promoter._id);
    expect(before.status).toBe(200);
    expect(before.body.name).toBe(Role.SALES_PROMOTER);
    expect(before.body.email).toBeUndefined();
    expect(before.body.phone).toBeUndefined();
    expect((await read(gone._id)).status).toBe(404);

    const day = new Date(new Date().toISOString().slice(0, 10));
    await TeamAssignment.create({ projectManagerId: pm._id, promoterId: promoter._id, startsAt: day, endsAt: day, createdBy: pm._id });
    expect((await read(promoter._id)).body.email).toBe(promoter.email);
  });

  it('requires hiring for CV sharing and never exposes contact publicly', async () => {
    for (const role of [Role.PROJECT_MANAGER]) {
      const applicant = await registerAs(role, `-applicant-${role}`);
      for (const handler of [enableShare, disableShare]) {
        const blocked = await applicant.client.call(handler, handler === enableShare ? 'POST' : 'DELETE', '/api/profiles/me/share');
        expect(blocked.status).toBe(403);
        expect(blocked.body.code).toBe('NOT_HIRED');
      }
    }

    const hired = await makeUser(Role.PROJECT_MANAGER, { email: email(Role.PROJECT_MANAGER, '-share'), hired: true });
    const client = (await loginAs(hired.email)).client;
    await client.call(patchOwnProfile, 'PATCH', '/api/profiles/me', { body: { phone: '+216 20 000 002', headline: 'Terrain' } });
    const enabled = await client.call(enableShare, 'POST', '/api/profiles/me/share');
    expect(enabled.status).toBe(200);
    const sharePath = enabled.body.shareUrl as string;
    const token = sharePath.split('/').pop()!;
    const cv = await new Client().call(getCv, 'GET', sharePath, { params: { token } });
    expect(cv.status).toBe(200);
    expect(cv.body).not.toHaveProperty('email');
    expect(cv.body).not.toHaveProperty('phone');
    expect((await client.call(disableShare, 'DELETE', '/api/profiles/me/share')).status).toBe(204);
    expect((await new Client().call(getCv, 'GET', sharePath, { params: { token } })).status).toBe(404);

    const company = await registerAs(Role.COMPANY, '-share');
    const denied = await company.client.call(enableShare, 'POST', '/api/profiles/me/share');
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBeUndefined();
    expect((await new Client().call(getCv, 'GET', '/api/cv/not-a-valid-token', { params: { token: 'not-a-valid-token' } })).status).toBe(404);
  });
});
