import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import mongoose, { Types } from 'mongoose';
import { hashPassword } from '../../src/lib/auth/password';

// The weekly hours on a phone: the PM sets the time of a day the promoter forgot to check out, approves the week, and
// the promoter sees it approved with the note. Accessibility scan of both screens.
test.use({ viewport: { width: 390, height: 844 } });

const password = 'team-hours-password';
const pmId = new Types.ObjectId(), spId = new Types.ObjectId(), assignmentId = new Types.ObjectId();
const PM = 'hours-pm@browser.test', SP = 'hours-sp@browser.test';
const storeToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(new Date());
const monday = (() => {
  const t = Date.parse(`${storeToday}T00:00:00Z`);
  return new Date(t - (((new Date(t).getUTCDay() + 6) % 7) + 7) * 86_400_000); // last week's Monday
})();
const dayN = (n: number) => new Date(monday.getTime() + n * 86_400_000);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const at = (d: Date, time: string) => new Date(`${iso(d)}T${time}:00+01:00`);

async function clean() {
  const db = mongoose.connection.db!;
  await db.collection('users').deleteMany({ $or: [{ _id: { $in: [pmId, spId] } }, { email: { $in: [PM, SP] } }] });
  await Promise.all(['teamassignments', 'teamcheckins', 'teamhoursfixes', 'teamtimesheets'].map((c) => db.collection(c).deleteMany({ projectManagerId: pmId })));
  await Promise.all(['sessions', 'notifications', 'professionalprofiles'].map((c) => db.collection(c).deleteMany({ userId: { $in: [pmId, spId] } })));
}

test.beforeAll(async () => {
  await mongoose.connect('mongodb://127.0.0.1:27017/thirdeye_browser_test');
  await clean();
  const db = mongoose.connection.db!;
  const base = { passwordHash: await hashPassword(password), isActive: true, hiredAt: new Date(), mustChangePassword: false, failedLogins: 0, skills: [] };
  await db.collection('users').insertMany([
    { ...base, _id: pmId, email: PM, name: 'Hours Manager', role: 'PROJECT_MANAGER' },
    { ...base, _id: spId, email: SP, name: 'Amel Hours', role: 'SALES_PROMOTER' },
  ]);
  await db.collection('professionalprofiles').insertOne({ userId: spId, phone: '+216 20 300 401', city: 'Tunis', bio: 'Tastings on supermarket stands.', skills: [new Types.ObjectId()], careerLevel: 'BEGINNER', stats: { missions: 0, hours: 0, brands: [], campaigns: [], ratingAvg: 0, ratingCount: 0, reliability: 0 }, experiences: [], languages: [] });
  await db.collection('teamassignments').insertOne({
    _id: assignmentId, projectManagerId: pmId, promoterId: spId, createdBy: pmId, startsAt: dayN(0), endsAt: dayN(1),
    storeName: 'Hours Market', place: 'Aisle 2', shift: { from: '09:00', to: '17:00' }, createdAt: new Date(), updatedAt: new Date(),
  });
  const base2 = { assignmentId, projectManagerId: pmId, promoterId: spId, onSite: true, createdAt: new Date(), updatedAt: new Date() };
  await db.collection('teamcheckins').insertMany([
    { ...base2, day: dayN(0), at: at(dayN(0), '09:00'), leftAt: at(dayN(0), '17:00') },
    { ...base2, day: dayN(1), at: at(dayN(1), '09:05') },
  ]);
});

test.afterAll(async () => {
  await clean();
  await mongoose.disconnect();
});

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function login(page: Page, email: string) {
  expect((await page.request.post('/api/auth/login', { data: { email, password } })).ok()).toBeTruthy();
}

async function axe(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}

test('the manager fixes a day and approves the week; the promoter sees it approved', async ({ page }) => {
  await login(page, PM);
  await page.goto(`/app/teams/hours?start=${iso(monday)}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Hours' })).toBeVisible();
  const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Amel Hours' }) });
  await expect(card.getByText('1 day to fix')).toBeVisible();
  await expect(card.getByText('No departure').filter({ visible: true })).toBeVisible();
  await axe(page);
  await page.screenshot({ path: 'test-results/hours-to-fix.png', fullPage: true });

  // From 768 px the days are a table: its "Set time" dialog has its own labelled fields (not the hidden phone copy's).
  const phone = page.viewportSize()!;
  await page.setViewportSize({ width: 1280, height: 900 });
  await card.getByRole('button', { name: /Set the time of Amel Hours on Tue/ }).filter({ visible: true }).click();
  await expect(page.getByRole('dialog').getByLabel('Hours', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog').getByLabel('Reason')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.setViewportSize(phone);

  // Set the time of Tuesday.
  await card.getByRole('button', { name: /Set the time of Amel Hours on Tue/ }).filter({ visible: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: /Time worked on Tue/ })).toBeVisible();
  await dialog.getByLabel('Hours', { exact: true }).fill('7');
  await dialog.getByLabel('Minutes').fill('45');
  await dialog.getByRole('button', { name: 'Save the time' }).click();
  await expect(dialog.getByText('Write the reason (3 characters at least).')).toBeVisible();
  await dialog.getByLabel('Reason').fill('Forgot to check out, left at 16:50');
  await axe(page);
  await dialog.getByRole('button', { name: 'Save the time' }).click();
  await expect(dialog).toBeHidden();
  await expect(card.getByText('Ready to approve')).toBeVisible();
  await expect(card.getByText('Set by you: "Forgot to check out, left at 16:50"').filter({ visible: true })).toBeVisible();

  await card.getByRole('button', { name: 'Approve the hours of Amel Hours: 15 h 45' }).click();
  await expect(card.getByText('Approved', { exact: true })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Set time' })).toHaveCount(0);
  await axe(page);
  await page.screenshot({ path: 'test-results/hours-approved.png', fullPage: true });

  // The mission summary uses the approved time, and gives a PDF.
  await page.goto(`/app/teams/summary/${assignmentId}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Mission summary' })).toBeVisible();
  await expect(page.getByText('15 h 45')).toBeVisible();
  await axe(page);
  await page.screenshot({ path: 'test-results/mission-summary.png', fullPage: true });
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download the PDF' }).click()]);
  expect(pdf.suggestedFilename()).toMatch(/^mission-amel-hours-.*\.pdf$/);

  // "Evaluate" starts from what really happened: came, on time (09:05 is within the grace), the 15 h 45 that count.
  await page.goto('/app/teams');
  await page.getByRole('button', { name: 'Evaluate Amel Hours' }).click();
  const evaluate = page.getByRole('dialog');
  await expect(evaluate.getByLabel('Hours worked')).toHaveValue('15.75');
  await expect(evaluate.getByText('Filled in from the check-ins and your corrections. Change it if needed.')).toBeVisible();
  await expect(evaluate.getByRole('radio', { name: 'Yes' })).toBeChecked();
  await expect(evaluate.getByRole('checkbox', { name: 'Arrived on time' })).toBeChecked();
  await axe(page);
  await page.keyboard.press('Escape');

  // The promoter's Missions page.
  await page.context().clearCookies();
  await login(page, SP);
  await page.goto('/app/missions#my-hours');
  const mine = page.locator('#my-hours');
  const week = mine.getByRole('listitem').filter({ hasText: `Week of` }).first();
  await expect(week.getByText('Approved', { exact: true })).toBeVisible();
  await expect(week.getByText('15 h 45')).toBeVisible();
  await week.getByText('See the days').click();
  await expect(week.getByText('Your project manager\'s note: "Forgot to check out, left at 16:50"')).toBeVisible();
  await axe(page);
  await mine.screenshot({ path: 'test-results/hours-promoter.png' });
});
