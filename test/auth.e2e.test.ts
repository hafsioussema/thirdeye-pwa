import mongoose from 'mongoose';
import { SignJWT } from 'jose';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as changePassword } from '@/app/api/auth/change-password/route';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as logout } from '@/app/api/auth/logout/route';
import { POST as refresh } from '@/app/api/auth/refresh/route';
import { POST as register } from '@/app/api/auth/register/route';
import { GET as health } from '@/app/api/health/route';
import { GET as docs } from '@/app/api/docs/route';
import { GET as openapi } from '@/app/api/openapi.json/route';
import { GET as listUsers, POST as createUser } from '@/app/api/users/route';
import { GET as getMe } from '@/app/api/users/me/route';
import { PATCH as patchProfile } from '@/app/api/users/me/profile/route';
import { PATCH as hireUser } from '@/app/api/users/[id]/hire/route';
import { PATCH as deactivateUser } from '@/app/api/users/[id]/deactivate/route';
import { Role } from '@/lib/auth/roles';
import { env } from '@/lib/env';
import { connectDb } from '@/lib/db';
import { route } from '@/lib/http/route';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { Skill, SkillCategory } from '@/models/Skill';
import { ProfessionalProfile } from '@/models/ProfessionalProfile';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

// Stand-in for any future business route of project managers / sales promoters.
const staffProbe = route({ summary: 'probe', access: [Role.PROJECT_MANAGER, Role.SALES_PROMOTER] }, async () => ({ ok: true }));

const email = (role: string) => `${role.toLowerCase()}@test.dev`;

/** Log in as `who` and return the client holding the session cookies. */
async function loginAs(who: string, password = PASSWORD) {
  const c = new Client();
  const res = await c.call(login, 'POST', '/api/auth/login', { body: { email: who, password } });
  return { c, res };
}

const signup = (body: Record<string, unknown>) =>
  new Client().call(register, 'POST', '/api/auth/register', { body: { name: 'N', password: PASSWORD, ...body } });

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), Skill.init(), ProfessionalProfile.init()]); // unique indexes must exist before the tests rely on them
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Session.deleteMany({}), RateLimit.deleteMany({}), ProfessionalProfile.deleteMany({}), Skill.deleteMany({})]);
  await Skill.create({ name: 'Négociation', category: SkillCategory.VENTE });
  await Skill.create({ name: 'Merchandising', category: SkillCategory.TERRAIN });
});

describe('authentication', () => {
  it('rejects requests without a token; public routes stay open', async () => {
    const c = new Client();
    expect((await c.call(getMe, 'GET', '/api/users/me')).status).toBe(401);
    expect((await c.call(health, 'GET', '/api/health')).status).toBe(200);
  });

  it('login sets httpOnly cookies and never returns tokens or the hash in the body', async () => {
    await makeUser(Role.HR_MANAGER);
    const { res } = await loginAs(email(Role.HR_MANAGER));
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: email(Role.HR_MANAGER), role: 'HR_MANAGER', mustChangePassword: false });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|refresh|accessToken|eyJ/i);
    const access = res.setCookies.find((c) => c.startsWith('access_token='))!;
    const refreshCookie = res.setCookies.find((c) => c.startsWith('refresh_token='))!;
    expect(access).toMatch(/HttpOnly/i);
    expect(access).toMatch(/SameSite=lax/i);
    expect(refreshCookie).toMatch(/HttpOnly/i);
    expect(refreshCookie).toMatch(/SameSite=strict/i);
    expect(refreshCookie).toContain('Path=/api/auth');
  });

  it('accepts the access token as a Bearer header too', async () => {
    await makeUser(Role.COMPANY);
    const { c } = await loginAs(email(Role.COMPANY));
    const res = await new Client().call(getMe, 'GET', '/api/users/me', { bearer: c.token });
    expect(res.status).toBe(200);
  });

  it('gives the same answer for unknown user and wrong password', async () => {
    await makeUser(Role.COMPANY);
    const a = await loginAs('nobody@test.dev');
    const b = await loginAs(email(Role.COMPANY), 'wrong-password-123');
    expect(a.res.status).toBe(401);
    expect(b.res.status).toBe(401);
    expect(a.res.body).toEqual(b.res.body);
  });

  it('locks the account after 5 failures, even for the right password', async () => {
    await makeUser(Role.COMPANY);
    for (let i = 0; i < 5; i++) await loginAs(email(Role.COMPANY), 'wrong-password-123');
    expect((await loginAs(email(Role.COMPANY))).res.status).toBe(401);
  });

  it('rejects forged tokens (wrong secret, wrong audience, alg none)', async () => {
    const u = await makeUser(Role.HR_MANAGER);
    const { c } = await loginAs(u.email);
    expect(c.token).toBeTruthy();
    const session = await Session.findOne().lean();
    const claims = { sid: String(session!._id) };
    const sign = (secret: string, aud: string) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(String(u._id))
        .setIssuer(env().jwtIssuer)
        .setAudience(aud)
        .setExpirationTime('5m')
        .sign(new TextEncoder().encode(secret));
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ ...claims, sub: String(u._id), iss: env().jwtIssuer, aud: env().jwtAudience, exp: 9999999999 })}.`;
    for (const token of [await sign('x'.repeat(40), env().jwtAudience), await sign(env().jwtSecret, 'someone-else'), none]) {
      expect((await new Client().call(getMe, 'GET', '/api/users/me', { bearer: token })).status).toBe(401);
    }
  });
});

describe('csrf and rate limiting', () => {
  it('blocks cookie-authenticated writes from another site, but not Bearer calls or same-origin calls', async () => {
    await makeUser(Role.COMPANY);
    const { c } = await loginAs(email(Role.COMPANY));
    const body = { currentPassword: PASSWORD, newPassword: 'a-brand-new-password' };
    const cross = { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' };
    const r = await c.call(changePassword, 'POST', '/api/auth/change-password', { body, headers: cross });
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('CSRF');
    expect((await c.call(changePassword, 'POST', '/api/auth/change-password', { body, headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await c.call(logout, 'POST', '/api/auth/logout', { headers: cross })).status).toBe(403);
    expect((await new Client().call(changePassword, 'POST', '/api/auth/change-password', { body, bearer: c.token, headers: cross })).status).toBe(204);
  });

  it('allows same-origin writes', async () => {
    await makeUser(Role.COMPANY);
    const { c } = await loginAs(email(Role.COMPANY));
    const same = { origin: 'http://localhost:3000', host: 'localhost:3000', 'sec-fetch-site': 'same-origin' };
    const res = await c.call(changePassword, 'POST', '/api/auth/change-password', {
      body: { currentPassword: PASSWORD, newPassword: 'a-brand-new-password' },
      headers: same,
    });
    expect(res.status).toBe(204);
  });

  it('rate limits login per IP', async () => {
    // All requests must fall in one fixed window, even when the real clock crosses a minute.
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    process.env.RATE_LIMIT_DISABLED = 'false';
    try {
      const statuses = [];
      for (let i = 0; i < 11; i++) statuses.push((await loginAs('nobody@test.dev')).res.status);
      expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
      expect(statuses[10]).toBe(429);
    } finally {
      clock.mockRestore();
      process.env.RATE_LIMIT_DISABLED = 'true';
    }
  });
});

describe('refresh rotation', () => {
  it('rotates the token and kills the session when an old one is replayed', async () => {
    await makeUser(Role.SALES_PROMOTER, { hired: true });
    const { c } = await loginAs(email(Role.SALES_PROMOTER));
    const first = c.jar.refresh_token;
    const stale = { ...c.jar };

    expect((await c.call(refresh, 'POST', '/api/auth/refresh')).status).toBe(200);
    expect(c.jar.refresh_token).not.toBe(first);
    expect((await c.call(getMe, 'GET', '/api/users/me')).status).toBe(200);

    const attacker = new Client();
    attacker.jar = { refresh_token: stale.refresh_token }; // replays the already-rotated token
    expect((await attacker.call(refresh, 'POST', '/api/auth/refresh')).status).toBe(401);
    expect((await c.call(refresh, 'POST', '/api/auth/refresh')).status).toBe(401); // even the newest one is now dead
    expect((await c.call(getMe, 'GET', '/api/users/me', { cookies: true })).status).toBe(401);
  });

  it('refuses refresh without a cookie and clears stale cookies', async () => {
    const c = new Client();
    c.jar = { refresh_token: 'garbage', access_token: 'garbage' };
    const res = await c.call(refresh, 'POST', '/api/auth/refresh');
    expect(res.status).toBe(401);
    expect(c.jar).toEqual({});
    expect((await new Client().call(refresh, 'POST', '/api/auth/refresh')).status).toBe(401);
  });
});

describe('logout and revocation take effect immediately', () => {
  it('logout invalidates the access token and the refresh token', async () => {
    await makeUser(Role.COMPANY);
    const { c } = await loginAs(email(Role.COMPANY));
    const { access_token, refresh_token } = c.jar;
    expect((await c.call(logout, 'POST', '/api/auth/logout')).status).toBe(204);
    expect((await new Client().call(getMe, 'GET', '/api/users/me', { bearer: access_token })).status).toBe(401);
    const old = new Client();
    old.jar = { refresh_token };
    expect((await old.call(refresh, 'POST', '/api/auth/refresh')).status).toBe(401);
  });

  it('a role change in the DB applies to tokens already issued', async () => {
    const u = await makeUser(Role.HR_MANAGER);
    const { c } = await loginAs(u.email);
    expect((await c.call(listUsers, 'GET', '/api/users')).status).toBe(200);
    await User.updateOne({ _id: u._id }, { role: Role.COMPANY });
    expect((await c.call(listUsers, 'GET', '/api/users')).status).toBe(403);
  });

  it('change-password signs out other devices and invalidates the old password', async () => {
    await makeUser(Role.PROJECT_MANAGER, { hired: true });
    const a = await loginAs(email(Role.PROJECT_MANAGER));
    const b = await loginAs(email(Role.PROJECT_MANAGER));
    const res = await a.c.call(changePassword, 'POST', '/api/auth/change-password', {
      body: { currentPassword: PASSWORD, newPassword: 'a-brand-new-password' },
    });
    expect(res.status).toBe(204);
    expect((await a.c.call(getMe, 'GET', '/api/users/me')).status).toBe(200);
    expect((await b.c.call(getMe, 'GET', '/api/users/me')).status).toBe(401);
    expect((await loginAs(email(Role.PROJECT_MANAGER))).res.status).toBe(401);
    expect((await loginAs(email(Role.PROJECT_MANAGER), 'a-brand-new-password')).res.status).toBe(200);
  });

  it('a wrong current password is a 400, not a 401', async () => {
    await makeUser(Role.COMPANY);
    const { c } = await loginAs(email(Role.COMPANY));
    const res = await c.call(changePassword, 'POST', '/api/auth/change-password', {
      body: { currentPassword: 'wrong-password-123', newPassword: 'a-brand-new-password' },
    });
    expect(res.status).toBe(400);
  });
});

describe('self sign-up', () => {
  it.each([Role.COMPANY, Role.PROJECT_MANAGER, Role.SALES_PROMOTER])('%s can register and is logged in', async (role) => {
    const c = new Client();
    const res = await c.call(register, 'POST', '/api/auth/register', {
      body: { email: ` ${role}@Test.dev `, name: 'N', password: PASSWORD, role },
    });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ email: email(role), role, mustChangePassword: false });
    expect((await c.call(getMe, 'GET', '/api/users/me')).status).toBe(200);
  });

  it.each([Role.ADMIN, Role.HR_MANAGER, Role.HYPERMARKET])('cannot register as %s', async (role) => {
    expect((await signup({ email: 'x@test.dev', role })).status).toBe(400);
    expect(await User.countDocuments()).toBe(0);
  });

  it('rejects privileged fields, weak passwords and duplicate emails', async () => {
    expect((await signup({ email: 'x@test.dev', role: Role.COMPANY, hiredAt: new Date(), isActive: true })).status).toBe(400);
    expect((await signup({ email: 'x@test.dev', role: Role.COMPANY, password: 'short' })).status).toBe(400);
    expect((await signup({ email: 'x@test.dev', role: Role.COMPANY })).status).toBe(201);
    expect((await signup({ email: 'X@test.dev', role: Role.COMPANY })).status).toBe(409);
  });
});

describe('applicants and hiring', () => {
  it('an unhired project manager can log in and edit their profile but nothing else', async () => {
    const c = new Client();
    const reg = await c.call(register, 'POST', '/api/auth/register', {
      body: { email: 'pm@test.dev', name: 'Pam', password: PASSWORD, role: Role.PROJECT_MANAGER },
    });
    expect(reg.body.user.hiredAt).toBeNull();

    const profile = await c.call(patchProfile, 'PATCH', '/api/users/me/profile', {
      body: { skills: ['Négociation', 'Merchandising'], phone: '+216 20 000 000', bio: 'Ten years in retail' },
    });
    expect(profile.status).toBe(200);
    expect(profile.body.skills).toEqual(['Négociation', 'Merchandising']);

    const blocked = await c.call(staffProbe, 'GET', '/api/probe');
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('NOT_HIRED');
    expect((await c.call(listUsers, 'GET', '/api/users')).status).toBe(403);
  });

  it('a sales promoter gets business access as soon as they sign up, without HR', async () => {
    const c = new Client();
    const reg = await c.call(register, 'POST', '/api/auth/register', {
      body: { email: 'sp@test.dev', name: 'Sam', password: PASSWORD, role: Role.SALES_PROMOTER },
    });
    expect(reg.body.user.hiredAt).toBeTruthy();
    expect((await c.call(staffProbe, 'GET', '/api/probe')).status).toBe(200);
  });

  it('a promoter created before direct access (no hiredAt) is treated as hired, and HR cannot hire them', async () => {
    const hr = (await loginAs((await makeUser(Role.HR_MANAGER)).email)).c;
    const legacy = await makeUser(Role.SALES_PROMOTER);
    const sp = (await loginAs(legacy.email)).c;
    expect((await sp.call(staffProbe, 'GET', '/api/probe')).status).toBe(200);
    const id = String(legacy._id);
    expect((await hr.call(hireUser, 'PATCH', `/api/users/${id}/hire`, { params: { id } })).status).toBe(404);
  });

  it('profile edits accept only profile fields', async () => {
    const c = new Client();
    await c.call(register, 'POST', '/api/auth/register', {
      body: { email: 'sp@test.dev', name: 'S', password: PASSWORD, role: Role.SALES_PROMOTER },
    });
    for (const evil of [{ role: Role.ADMIN }, { hiredAt: new Date() }, { isActive: true }, { email: 'a@b.dev' }, { skills: ['a', 'a'] }]) {
      expect((await c.call(patchProfile, 'PATCH', '/api/users/me/profile', { body: evil })).status).toBe(400);
    }
  });

  it('non-staff roles cannot use the staff profile route', async () => {
    const c = new Client();
    await c.call(register, 'POST', '/api/auth/register', { body: { email: 'co@test.dev', name: 'C', password: PASSWORD, role: Role.COMPANY } });
    expect((await c.call(patchProfile, 'PATCH', '/api/users/me/profile', { body: { bio: 'x' } })).status).toBe(403);
  });

  it('HR hires an applicant, who then gets business access without logging in again', async () => {
    const hrUser = await makeUser(Role.HR_MANAGER);
    const hr = (await loginAs(hrUser.email)).c;
    const pm = new Client();
    const reg = await pm.call(register, 'POST', '/api/auth/register', {
      body: { email: 'pm@test.dev', name: 'Pam', password: PASSWORD, role: Role.PROJECT_MANAGER },
    });
    const id = reg.body.user.id;
    expect((await pm.call(staffProbe, 'GET', '/api/probe')).status).toBe(403);

    const hired = await hr.call(hireUser, 'PATCH', `/api/users/${id}/hire`, { params: { id } });
    expect(hired.status).toBe(200);
    expect(hired.body.hiredAt).toBeTruthy();
    expect((await pm.call(staffProbe, 'GET', '/api/probe')).status).toBe(200);
    expect((await hr.call(hireUser, 'PATCH', `/api/users/${id}/hire`, { params: { id } })).status).toBe(409);
    expect(String((await User.findById(id).lean())!.hiredBy)).toBe(String(hrUser._id));
  });

  it('nobody but HR can hire; HR cannot hire non-staff; malformed ids are a 400', async () => {
    await makeUser(Role.HR_MANAGER);
    await makeUser(Role.ADMIN);
    const applicant = await makeUser(Role.PROJECT_MANAGER);
    const company = await makeUser(Role.COMPANY);
    const hr = (await loginAs(email(Role.HR_MANAGER))).c;
    const admin = (await loginAs(email(Role.ADMIN))).c;
    const co = (await loginAs(email(Role.COMPANY))).c;
    const hire = (c: Client, id: string) => c.call(hireUser, 'PATCH', `/api/users/${id}/hire`, { params: { id } });
    expect((await hire(admin, String(applicant._id))).status).toBe(403);
    expect((await hire(co, String(applicant._id))).status).toBe(403);
    expect((await hire(hr, String(company._id))).status).toBe(404);
    expect((await hire(hr, 'not-an-id')).status).toBe(400);
    expect((await hire(hr, '0123456789abcdef01234567')).status).toBe(404);
  });
});

describe('admin-managed accounts', () => {
  it('admin creates HR_MANAGER / HYPERMARKET / ADMIN with a temporary password; nobody else can', async () => {
    await makeUser(Role.ADMIN);
    const admin = (await loginAs(email(Role.ADMIN))).c;
    for (const role of [Role.HR_MANAGER, Role.HYPERMARKET, Role.ADMIN]) {
      const res = await admin.call(createUser, 'POST', '/api/users', {
        body: { email: `new-${role}@test.dev`, name: 'N', password: PASSWORD, role },
      });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ role, mustChangePassword: true });
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);
    }
    for (const role of [Role.COMPANY, Role.PROJECT_MANAGER, Role.SALES_PROMOTER]) {
      const res = await admin.call(createUser, 'POST', '/api/users', {
        body: { email: `no-${role}@test.dev`, name: 'N', password: PASSWORD, role },
      });
      expect(res.status).toBe(400);
    }
    for (const role of [Role.HR_MANAGER, Role.HYPERMARKET, Role.COMPANY, Role.PROJECT_MANAGER, Role.SALES_PROMOTER]) {
      await makeUser(role, { hired: true });
      const c = (await loginAs(email(role))).c;
      const res = await c.call(createUser, 'POST', '/api/users', {
        body: { email: 'x@test.dev', name: 'N', password: PASSWORD, role: Role.HR_MANAGER },
      });
      expect(res.status).toBe(403);
    }
  });

  it('a user with a temporary password is blocked everywhere except changing it', async () => {
    await makeUser(Role.HR_MANAGER, { mustChangePassword: true });
    const { c, res } = await loginAs(email(Role.HR_MANAGER));
    expect(res.body.user.mustChangePassword).toBe(true);

    const blocked = await c.call(listUsers, 'GET', '/api/users');
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    expect((await c.call(getMe, 'GET', '/api/users/me')).status).toBe(200);
    const changed = await c.call(changePassword, 'POST', '/api/auth/change-password', {
      body: { currentPassword: PASSWORD, newPassword: 'my-own-new-password' },
    });
    expect(changed.status).toBe(204);
    expect((await c.call(listUsers, 'GET', '/api/users')).status).toBe(200);
  });
});

describe('authorization scope (RBAC + data layer)', () => {
  it('HR sees and manages only project managers and sales promoters', async () => {
    await makeUser(Role.HR_MANAGER);
    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.COMPANY, Role.PROJECT_MANAGER, Role.SALES_PROMOTER]) await makeUser(role);
    const hr = (await loginAs(email(Role.HR_MANAGER))).c;

    const list = await hr.call(listUsers, 'GET', '/api/users');
    expect(list.body.map((u: { role: string }) => u.role).sort()).toEqual([Role.PROJECT_MANAGER, Role.SALES_PROMOTER]);
    expect((await hr.call(listUsers, 'GET', `/api/users?role=${Role.ADMIN}`)).body).toEqual([]); // a filter must never widen the scope
    // Only project managers wait for HR: sales promoters are never applicants.
    expect((await hr.call(listUsers, 'GET', '/api/users?hired=false')).body.map((u: { role: string }) => u.role)).toEqual([Role.PROJECT_MANAGER]);
    expect((await hr.call(listUsers, 'GET', '/api/users?role=NOPE')).status).toBe(400);

    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.COMPANY]) {
      const target = (await User.findOne({ role }).lean())!;
      const id = String(target._id);
      expect((await hr.call(deactivateUser, 'PATCH', `/api/users/${id}/deactivate`, { params: { id } })).status).toBe(404);
      expect((await User.findById(id).lean())!.isActive).toBe(true);
    }
    const staff = String((await User.findOne({ role: Role.SALES_PROMOTER }).lean())!._id);
    expect((await hr.call(deactivateUser, 'PATCH', `/api/users/${staff}/deactivate`, { params: { id: staff } })).status).toBe(200);
  });

  it('admin sees everyone and can deactivate anyone but themselves', async () => {
    const admin0 = await makeUser(Role.ADMIN);
    const hr = await makeUser(Role.HR_MANAGER);
    await makeUser(Role.COMPANY);
    const admin = (await loginAs(email(Role.ADMIN))).c;
    expect((await admin.call(listUsers, 'GET', '/api/users')).body).toHaveLength(3);
    const self = String(admin0._id);
    expect((await admin.call(deactivateUser, 'PATCH', `/api/users/${self}/deactivate`, { params: { id: self } })).status).toBe(400);
    const other = String(hr._id);
    expect((await admin.call(deactivateUser, 'PATCH', `/api/users/${other}/deactivate`, { params: { id: other } })).status).toBe(200);
  });

  it('only ADMIN and HR_MANAGER can list users', async () => {
    for (const role of Object.values(Role)) await makeUser(role, { hired: true });
    for (const role of Object.values(Role)) {
      const c = (await loginAs(email(role))).c;
      expect((await c.call(getMe, 'GET', '/api/users/me')).status).toBe(200);
      expect((await c.call(listUsers, 'GET', '/api/users')).status).toBe(role === Role.ADMIN || role === Role.HR_MANAGER ? 200 : 403);
    }
  });

  it('deactivating a user cuts off their live session and blocks login', async () => {
    await makeUser(Role.HR_MANAGER);
    const target = await makeUser(Role.SALES_PROMOTER, { hired: true });
    const hr = (await loginAs(email(Role.HR_MANAGER))).c;
    const victim = (await loginAs(target.email)).c;
    const id = String(target._id);
    expect((await hr.call(deactivateUser, 'PATCH', `/api/users/${id}/deactivate`, { params: { id } })).status).toBe(200);
    expect((await victim.call(getMe, 'GET', '/api/users/me')).status).toBe(401);
    expect((await loginAs(target.email)).res.status).toBe(401);
  });
});

describe('api docs', () => {
  it('serves an OpenAPI document with every route and the security schemes', async () => {
    const res = await new Client().call(openapi, 'GET', '/api/openapi.json');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining(['/api/auth/login', '/api/auth/register', '/api/users', '/api/users/{id}/hire', '/api/health']),
    );
    expect(res.body.components.securitySchemes).toMatchObject({ cookieAuth: { type: 'apiKey' }, bearerAuth: { type: 'http' } });
    expect(res.body.paths['/api/auth/register'].post.requestBody.content['application/json'].schema.properties.role.enum).toEqual([
      'COMPANY', 'PROJECT_MANAGER', 'SALES_PROMOTER',
    ]);
    expect((await new Client().call(docs, 'GET', '/api/docs')).status).toBe(200);
  });
});
