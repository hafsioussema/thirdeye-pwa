import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as captureR from '@/app/api/engagement/sessions/[id]/capture/route';
import * as publicImageR from '@/app/api/engagement/public/images/[key]/route';
import * as imagesR from '@/app/api/engagement/images/route';
import * as surveyR from '@/app/api/engagement/surveys/[id]/route';
import * as surveyPublishR from '@/app/api/engagement/surveys/[id]/publish/route';
import * as surveyReviseR from '@/app/api/engagement/surveys/[id]/revise/route';
import * as surveysR from '@/app/api/engagement/surveys/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { publicImage } from '@/lib/engagement/images';
import { EngagementImage } from '@/models/EngagementImage';
import { makeUser } from './helpers';
import { anon, brandWorld, hex, info, initModels, liveSession, loginAs, QUESTIONS, tokenOf, wipe } from './engagement-helpers';

delete process.env.GROQ_API_KEY;
beforeAll(async () => {
  await connectDb();
  await initModels();
});
afterAll(() => mongoose.disconnect());
beforeEach(wipe);

// Smallest valid-looking headers: the server recognises the type from the bytes.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]), Buffer.alloc(200, 1), Buffer.from([0xff, 0xd9])]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100, 2)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP'), Buffer.alloc(100, 3)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const HTML = Buffer.from('<html><script>alert(1)</script></html>');
const GIF = Buffer.from('GIF89a' + 'x'.repeat(100));

const upload = (c: Awaited<ReturnType<typeof loginAs>>, bytes: Buffer) => c.call(imagesR.POST, 'POST', '/api/engagement/images', { body: { data: bytes.toString('base64') } });
const withImage = (key: string, alt = 'Pot de yaourt nature') => [{ ...QUESTIONS[0], image: { key, alt } }, QUESTIONS[1], QUESTIONS[2]];

describe('question images: upload', () => {
  it('accepts JPEG, PNG and WebP, stores base64 and serves the original bytes', async () => {
    const w = await brandWorld();
    const keys = new Set<string>();
    for (const [bytes, type] of [[JPEG, 'image/jpeg'], [PNG, 'image/png'], [WEBP, 'image/webp']] as const) {
      const r = await upload(w.c, bytes);
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ contentType: type, size: bytes.length });
      expect(r.body.key).toMatch(/^[a-f\d]{32}$/);
      expect(r.body.url).toBe(`/api/engagement/public/images/${r.body.key}`);
      keys.add(r.body.key);
      const stored = await EngagementImage.findOne({ key: r.body.key }).lean();
      expect(stored?.data).toBe(bytes.toString('base64'));
      expect(stored?.bytes).toBeUndefined();
      expect(await publicImage(r.body.key)).toEqual({ bytes, contentType: type });
    }
    expect(keys.size).toBe(3);
  });

  it('refuses anything that is not one of those three, whatever it is called', async () => {
    const w = await brandWorld();
    for (const bytes of [SVG, HTML, GIF, Buffer.from('plain text'), Buffer.alloc(0)]) {
      const r = await upload(w.c, bytes);
      expect([400, 415], `${bytes.subarray(0, 12)}`).toContain(r.status);
    }
    expect((await w.c.call(imagesR.POST, 'POST', '', { body: { data: 'not base64 !!!' } })).body.code).toBe('IMAGE_INVALID');
    // Buffer.from silently accepts missing padding: require complete, canonical base64.
    expect((await w.c.call(imagesR.POST, 'POST', '', { body: { data: JPEG.toString('base64').replace(/=+$/, '') } })).body.code).toBe('IMAGE_INVALID');
    expect((await w.c.call(imagesR.POST, 'POST', '', { body: { data: JPEG.toString('base64'), contentType: 'image/svg+xml' } })).status).toBe(400); // strict body
    expect(await EngagementImage.countDocuments()).toBe(0);
  });

  it('refuses a picture over the size ceiling', async () => {
    const w = await brandWorld();
    const big = Buffer.concat([JPEG, Buffer.alloc(420 * 1024, 7)]);
    const r = await upload(w.c, big);
    expect([400, 413]).toContain(r.status);
    expect(await EngagementImage.countDocuments()).toBe(0);
  });

  it('is for brands only', async () => {
    for (const role of [Role.ADMIN, Role.HYPERMARKET, Role.HR_MANAGER, Role.PROJECT_MANAGER, Role.SALES_PROMOTER]) {
      const c = await loginAs((await makeUser(role, { hired: true })).email);
      expect((await upload(c, JPEG)).status, role).toBe(403);
    }
    expect((await upload(anon(), JPEG)).status).toBe(401);
  });
});

describe('question images: in surveys', () => {
  it('saves, replaces and removes a question picture when editing a draft', async () => {
    const w = await brandWorld();
    const first = (await upload(w.c, JPEG)).body.key as string;
    const replacement = (await upload(w.c, PNG)).body.key as string;
    const draft = await w.c.call(surveysR.POST, 'POST', '', { body: { title: 'Images', questions: withImage(first) } });
    expect(draft.status).toBe(201);
    const params = { id: draft.body.id };
    expect((await w.c.call(surveyR.GET, 'GET', '', { params })).body.questions[0].image.key).toBe(first);
    expect((await w.c.call(surveyR.PATCH, 'PATCH', '', { params, body: { questions: withImage(replacement, 'Nouvel emballage') } })).status).toBe(200);
    expect((await w.c.call(surveyR.GET, 'GET', '', { params })).body.questions[0].image).toEqual({ key: replacement, alt: 'Nouvel emballage' });
    expect((await w.c.call(surveyR.PATCH, 'PATCH', '', { params, body: { questions: QUESTIONS } })).status).toBe(200);
    expect((await w.c.call(surveyR.GET, 'GET', '', { params })).body.questions[0].image).toBeUndefined();
    // Removing a reference must not break other surveys using the same immutable picture.
    expect((await publicImage(first))?.bytes).toEqual(JPEG);
  });

  it('a brand can only use its own pictures; unknown or foreign keys are refused', async () => {
    const w = await brandWorld('a');
    const o = await brandWorld('b');
    const mine = (await upload(w.c, JPEG)).body.key as string;
    const theirs = (await upload(o.c, PNG)).body.key as string;
    const create = (key: string) => w.c.call(surveysR.POST, 'POST', '/api/engagement/surveys', { body: { title: 'Avec image', questions: withImage(key) } });
    expect((await create(mine)).status).toBe(201);
    expect((await create(theirs)).body.code).toBe('IMAGE_NOT_FOUND');
    expect((await create('f'.repeat(32))).body.code).toBe('IMAGE_NOT_FOUND');
    expect((await create('not-a-key')).status).toBe(400);
    // the alt text is mandatory
    expect((await w.c.call(surveysR.POST, 'POST', '/api/engagement/surveys', { body: { title: 'x', questions: [{ ...QUESTIONS[0], image: { key: mine, alt: '  ' } }] } })).status).toBe(400);
    // editing a draft re-checks too
    const draft = (await create(mine)).body;
    expect((await w.c.call(surveyR.PATCH, 'PATCH', '', { params: { id: draft.id }, body: { questions: withImage(theirs) } })).body.code).toBe('IMAGE_NOT_FOUND');
  });

  it('the picture stays with a published version, a new version and a duplicate', async () => {
    const w = await brandWorld();
    const key = (await upload(w.c, WEBP)).body.key as string;
    const s = (await w.c.call(surveysR.POST, 'POST', '/api/engagement/surveys', { body: { title: 'Avec image', questions: withImage(key) } })).body;
    expect((await w.c.call(surveyPublishR.POST, 'POST', '', { params: { id: s.id } })).status).toBe(200);
    expect((await w.c.call(surveyR.PATCH, 'PATCH', '', { params: { id: s.id }, body: { questions: withImage(key, 'autre') } })).body.code).toBe('SURVEY_IMMUTABLE');
    const v2 = (await w.c.call(surveyReviseR.POST, 'POST', '', { params: { id: s.id } })).body;
    expect(v2.questions[0].image).toEqual({ key, alt: 'Pot de yaourt nature' });
    expect((await w.c.call(surveyR.GET, 'GET', '', { params: { id: s.id } })).body.questions[0].image.key).toBe(key); // v1 untouched
  });
});

describe('question images: what customers get', () => {
  it('keeps serving legacy binary images without rewriting them', async () => {
    const w = await brandWorld();
    const key = 'a'.repeat(32);
    await EngagementImage.create({ companyId: w.user._id, createdBy: w.user._id, key, contentType: 'image/png', size: PNG.length, bytes: PNG });
    expect(await publicImage(key)).toEqual({ bytes: PNG, contentType: 'image/png' });
    const r = await anon().call(publicImageR.GET, 'GET', '', { params: { key } });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/png');
    expect(Number(r.headers.get('content-length'))).toBe(PNG.length);
    expect((await EngagementImage.findOne({ key }).lean())?.data).toBeUndefined();
  });

  async function live() {
    const w = await brandWorld();
    const key = (await upload(w.c, JPEG)).body.key as string;
    const s = (await w.c.call(surveysR.POST, 'POST', '/api/engagement/surveys', { body: { title: 'Avec image', campaignId: String(w.campaign._id), questions: withImage(key) } })).body;
    await w.c.call(surveyPublishR.POST, 'POST', '', { params: { id: s.id } });
    const session = await liveSession(w, { surveyId: s.id });
    return { w, key, session };
  }

  it('the public survey carries the picture reference and its description, and nothing more', async () => {
    const { key, session } = await live();
    const view = (await info(tokenOf(session.id))).body;
    expect(view.survey.questions[0].image).toEqual({ key, alt: 'Pot de yaourt nature' });
    expect(view.survey.questions[1].image).toBeUndefined();
    expect(JSON.stringify(view)).not.toMatch(/companyId|bytes|contentType/);
  });

  it('serves the bytes with no login, as an inert, cacheable image', async () => {
    const { key } = await live();
    const r = await anon().call(publicImageR.GET, 'GET', '', { params: { key } });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/jpeg');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('cache-control')).toContain('immutable');
    expect(r.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(Number(r.headers.get('content-length'))).toBe(JPEG.length);
  });

  it('unknown, malformed and guessed keys are plain 404s', async () => {
    await live();
    for (const key of ['f'.repeat(32), 'short', hex(), '../../etc/passwd', 'A'.repeat(32)]) {
      expect((await anon().call(publicImageR.GET, 'GET', '', { params: { key } })).status, key).toBe(404);
    }
  });

  it('assisted capture receives the picture reference for the device to keep offline', async () => {
    const { w, key, session } = await live();
    const def = (await (await loginAs(w.promoter.email)).call(captureR.GET, 'GET', '', { params: { id: session.id } })).body;
    expect(def.variants[0].survey.questions[0].image).toEqual({ key, alt: 'Pot de yaourt nature' });
  });
});
