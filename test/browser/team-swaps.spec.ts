import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import mongoose, { Types } from 'mongoose';
import { hashPassword } from '../../src/lib/auth/password';

// On a phone: a promoter says which days they can't work, asks a colleague to take a day of their mission, the
// colleague takes it, the manager approves it on the Week planner, and the day shows on the colleague's Missions page.
test.use({ viewport: { width: 390, height: 844 } });

const password = 'team-swaps-password';
const pmId = new Types.ObjectId(), linaId = new Types.ObjectId(), amelId = new Types.ObjectId();
const PM = 'swaps-pm@browser.test', LINA = 'swaps-lina@browser.test', AMEL = 'swaps-amel@browser.test';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(new Date());
const dayN = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000);
const short = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

async function clean() {
  const db = mongoose.connection.db!;
  const ids = [pmId, linaId, amelId];
  await db.collection('users').deleteMany({ $or: [{ _id: { $in: ids } }, { email: { $in: [PM, LINA, AMEL] } }] });
  await Promise.all(['teamassignments', 'teamswaps'].map((c) => db.collection(c).deleteMany({ projectManagerId: pmId })));
  await Promise.all(['sessions', 'notifications', 'professionalprofiles'].map((c) => db.collection(c).deleteMany({ userId: { $in: ids } })));
  await db.collection('teamunavailabilities').deleteMany({ promoterId: { $in: ids } });
}

test.beforeAll(async () => {
  await mongoose.connect('mongodb://127.0.0.1:27017/thirdeye_browser_test');
  await clean();
  const db = mongoose.connection.db!;
  const base = { passwordHash: await hashPassword(password), isActive: true, hiredAt: new Date(), mustChangePassword: false, failedLogins: 0, skills: [] };
  await db.collection('users').insertMany([
    { ...base, _id: pmId, email: PM, name: 'Swaps Manager', role: 'PROJECT_MANAGER' },
    { ...base, _id: linaId, email: LINA, name: 'Lina Swap', role: 'SALES_PROMOTER' },
    { ...base, _id: amelId, email: AMEL, name: 'Amel Swap', role: 'SALES_PROMOTER' },
  ]);
  const profile = (userId: Types.ObjectId) => ({ userId, phone: '+216 20 300 402', city: 'Tunis', bio: 'Tastings and sales on supermarket stands.', skills: [new Types.ObjectId()], careerLevel: 'BEGINNER', stats: { missions: 0, hours: 0, brands: [], campaigns: [], ratingAvg: 0, ratingCount: 0, reliability: 0 }, experiences: [], languages: [] });
  await db.collection('professionalprofiles').insertMany([profile(linaId), profile(amelId)]);
  const mission = { projectManagerId: pmId, createdBy: pmId, shift: { from: '10:00', to: '18:00' }, createdAt: new Date(), updatedAt: new Date() };
  await db.collection('teamassignments').insertMany([
    // Running since yesterday: the coming days of a mission already started can be handed over too.
    { ...mission, promoterId: linaId, startsAt: dayN(-1), endsAt: dayN(3), storeName: 'Swap Market', place: 'Aisle 4' },
    // Amel worked for the same manager last week: a colleague of the team.
    { ...mission, promoterId: amelId, startsAt: dayN(-8), endsAt: dayN(-6), storeName: 'Other Market' },
  ]);
});

test.afterAll(async () => {
  await clean();
  await mongoose.disconnect();
});

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function loginAs(page: Page, email: string) {
  await page.context().clearCookies();
  expect((await page.request.post('/api/auth/login', { data: { email, password } })).ok()).toBeTruthy();
  await page.goto('about:blank'); // the next page is loaded fresh, even at the same address with a #hash
}

async function axe(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}

test("days off, then a day swap from ask to approval", async ({ page }) => {
  await loginAs(page, LINA);
  await page.goto('/app/missions');
  // Days she can't work: a period after her mission.
  const off = page.getByRole('region', { name: "Days I can't work" });
  await off.getByLabel('From').fill(new Date(dayN(10)).toISOString().slice(0, 10));
  await off.getByLabel('To').fill(new Date(dayN(11)).toISOString().slice(0, 10));
  await off.getByLabel('Note for yourself (optional)').fill('Exams');
  await off.getByRole('button', { name: 'Add these days' }).click();
  await expect(off.getByText("Saved. Managers won't plan you on these days.")).toBeVisible();
  await expect(off.getByText('Exams', { exact: true })).toBeVisible();

  // Ask Amel to take the second day.
  const swaps = page.getByRole('region', { name: 'Swap a day' });
  await swaps.getByLabel('Day to hand over').selectOption({ label: short(dayN(3)) });
  await swaps.getByLabel('Colleague').selectOption({ label: 'Amel Swap' });
  await swaps.getByLabel('Message (optional)').fill('Family event');
  await swaps.getByRole('button', { name: 'Ask' }).click();
  await expect(swaps.getByText('Waiting for your colleague')).toBeVisible();
  // That day is no longer offered; the other coming days are.
  await expect(swaps.getByLabel('Day to hand over').getByRole('option', { name: short(dayN(3)) })).toHaveCount(0);
  await expect(swaps.getByLabel('Day to hand over').getByRole('option', { name: short(dayN(2)) })).toHaveCount(1);
  await axe(page);
  await page.screenshot({ path: 'test-results/swaps-asked.png', fullPage: true });

  // Amel takes it.
  await loginAs(page, AMEL);
  await page.goto('/app/missions#swaps');
  const asked = page.getByRole('region', { name: 'Swap a day' });
  await expect(asked.getByText(`Lina Swap asks you to take ${short(dayN(3))}`)).toBeVisible();
  await asked.getByRole('button', { name: `Take Lina Swap's day on ${short(dayN(3))}` }).click();
  await expect(asked.getByText('Waiting for the manager')).toBeVisible();

  // The manager approves on the Week planner.
  await loginAs(page, PM);
  await page.goto('/app/teams/week#swaps');
  const waiting = page.getByRole('region', { name: 'Day swaps to approve' });
  await expect(waiting.getByText(`Lina Swap hands over ${short(dayN(3))} to Amel Swap`)).toBeVisible();
  await axe(page);
  await page.screenshot({ path: 'test-results/swaps-manager.png', fullPage: true });
  await waiting.getByRole('button', { name: /^Approve the swap/ }).click();
  await expect(waiting).toBeHidden();

  // Amel now has that day.
  await loginAs(page, AMEL);
  await page.goto('/app/missions');
  await expect(page.getByRole('region', { name: 'Swap a day' }).getByText('Approved: this day is yours')).toBeVisible();
  await expect(page.getByText('Swap Market').first()).toBeVisible();
  await axe(page);
});
