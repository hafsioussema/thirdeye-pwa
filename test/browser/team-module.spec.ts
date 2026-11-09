import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import mongoose, { Types } from 'mongoose';
import { hashPassword } from '../../src/lib/auth/password';

// The Project Manager module in a real production build (service worker on), on a phone: what the API tests can't
// reach. A stand photo resized on the phone, the hours file, an accessibility scan of every screen, a check-in taken
// without a network and sent once it is back, and the PM's read-only copy shown offline.
const password = 'team-browser-password';
const pmId = new Types.ObjectId(), spId = new Types.ObjectId(), assignmentId = new Types.ObjectId();
const PM = 'team-pm@browser.test', SP = 'team-sp@browser.test';
const stand = { lat: 36.8782, lng: 10.3247 };
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(new Date());
const day = new Date(`${today}T00:00:00Z`);
// An 8x8 PNG: enough for the phone to decode and resize it.
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPQy47DihiGlgQAFTA9wfOFpaAAAAAASUVORK5CYII=', 'base64');

const ids = [pmId, spId];
async function clean() {
  const db = mongoose.connection.db!;
  await db.collection('users').deleteMany({ $or: [{ _id: { $in: ids } }, { email: { $in: [PM, SP] } }] });
  await Promise.all(['teamassignments', 'teamcheckins', 'teamphotos', 'teamdayreports', 'teamabsences'].map((c) => db.collection(c).deleteMany({ projectManagerId: pmId })));
  await Promise.all(['sessions', 'notifications', 'professionalprofiles'].map((c) => db.collection(c).deleteMany({ userId: { $in: ids } })));
}

test.beforeAll(async () => {
  await mongoose.connect('mongodb://127.0.0.1:27017/thirdeye_browser_test');
  await clean();
  const db = mongoose.connection.db!;
  const passwordHash = await hashPassword(password);
  const base = { passwordHash, isActive: true, hiredAt: new Date(), mustChangePassword: false, failedLogins: 0, skills: [] };
  await db.collection('users').insertMany([
    { ...base, _id: pmId, email: PM, name: 'Browser Manager', role: 'PROJECT_MANAGER' },
    { ...base, _id: spId, email: SP, name: 'Lina Browser', role: 'SALES_PROMOTER', phone: '+216 20 300 400' },
  ]);
  await db.collection('professionalprofiles').insertOne({ userId: spId, phone: '+216 20 300 400', city: 'Tunis', bio: 'Tasting and sales on supermarket stands.', skills: [new Types.ObjectId()], careerLevel: 'BEGINNER', stats: { missions: 0, hours: 0, brands: [], campaigns: [], ratingAvg: 0, ratingCount: 0, reliability: 0 }, experiences: [], languages: [] });
  await db.collection('teamassignments').insertOne({
    _id: assignmentId, projectManagerId: pmId, promoterId: spId, startsAt: day, endsAt: day, createdBy: pmId,
    storeName: 'Browser Market', place: 'Aisle 3', location: stand, shift: { from: '00:00', to: '23:59' }, goals: { sales: 10, contacts: 30 },
    createdAt: new Date(), updatedAt: new Date(),
  });
});

test.afterAll(async () => {
  await clean();
  await mongoose.disconnect();
});

test.beforeEach(async ({ context, page }) => {
  // axe measures the screens once they are drawn, not halfway through a card fading in.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: stand.lat, longitude: stand.lng, accuracy: 20 });
});

async function login(page: Page, email: string, path: string) {
  expect((await page.request.post('/api/auth/login', { data: { email, password } })).ok()).toBeTruthy();
  await page.goto(path);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

async function accessible(page: Page, path: string) {
  await page.goto(path);
  await expect(page, `${path} opened`).toHaveURL(new RegExp(`${path}$`));
  await expect(page.locator('h1').first()).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${path} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  // The page never scrolls sideways (a wide calendar scrolls inside its own box).
  const wide = await page.evaluate(() => {
    // body hides what goes past the phone's edge: that content would be cut off, so only a box of the page may clip it.
    const clipped = (el: Element) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return true; return false; };
    return [...document.body.querySelectorAll('*')].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1 && !clipped(el)).slice(0, 5).map((el) => `${el.tagName}.${el.className}`.slice(0, 160));
  });
  expect(wide, `${path} wider than the phone`).toEqual([]);
}

test('promoter: accessible screens, a check-in taken offline then sent, and a stand photo', async ({ page, context }) => {
  await login(page, SP, '/app/missions');
  for (const path of ['/app/missions', '/app/rapports']) await accessible(page, path);

  // The Missions page is kept for offline use when the promoter's app asks.
  await page.goto('/app/missions');
  await expect.poll(() => page.evaluate(async () => {
    for (const name of await caches.keys()) if (await (await caches.open(name)).match('/app/missions')) return true;
    return false;
  }), { timeout: 20_000 }).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hello Lina' })).toBeVisible();
  await page.getByRole('button', { name: 'Check in', exact: true }).click();
  await expect(page.getByText('Kept on the phone, sent when the network is back').first()).toBeVisible();
  await page.screenshot({ path: 'test-results/team-promoter-offline.png', fullPage: true });

  const takenAt = Date.now();
  await context.setOffline(false);
  // Sent by itself once the network is back, with the time it was taken on the phone ("taken offline" is shown only
  // when it arrives minutes later, see whenOf).
  await expect.poll(async () => (await mongoose.connection.db!.collection('teamcheckins').findOne({ assignmentId }))?.at?.getTime() ?? 0, { timeout: 20_000 }).toBeGreaterThan(0);
  const kept = await mongoose.connection.db!.collection('teamcheckins').findOne({ assignmentId });
  expect(Math.abs(kept!.at.getTime() - takenAt)).toBeLessThan(15_000);
  expect(kept!.onSite).toBe(true);

  // Once there, the photo of the stand: resized on the phone, sent, and shown from the server.
  await page.goto('/app/missions');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Take a photo' }).click()]);
  await chooser.setFiles({ name: 'stand.png', mimeType: 'image/png', buffer: png });
  const thumb = page.getByRole('img', { name: 'Photo of your stand' });
  await expect(thumb).toBeVisible();
  await expect.poll(() => thumb.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect(await mongoose.connection.db!.collection('teamphotos').countDocuments({ assignmentId })).toBe(1);
  await accessible(page, '/app/missions');
});

test('project manager: accessible screens, the hours file, and the team copy offline', async ({ page, context }) => {
  await login(page, PM, '/app');
  for (const path of ['/app', '/app/missions', '/app/teams', '/app/teams/week', '/app/teams/briefs', '/app/rapports', `/app/teams/${assignmentId}`]) await accessible(page, path);

  await page.goto('/app/rapports');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Export the hours (CSV)' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^team-hours-.*\.csv$/);
  const csv = await readFile((await download.path())!, 'utf8');
  expect(csv.split('\n')[0]).toContain('Date;Promoter;Store');
  expect(csv).toContain(`${today};Lina Browser;Browser Market;Aisle 3`);

  // The dashboard keeps a copy of today's missions and the team; offline, a PM page shows it instead.
  await page.goto('/app');
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('teams.offline.copy'))).toBe(true);
  await context.setOffline(true);
  await page.goto('/app/missions').catch(() => {});
  await expect(page.getByText('Offline: the copy kept on this phone')).toBeVisible();
  await expect(page.getByText('Lina Browser').first()).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.screenshot({ path: 'test-results/team-pm-offline.png', fullPage: true });
  await context.setOffline(false);
});
