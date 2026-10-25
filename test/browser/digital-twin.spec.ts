import { test, expect } from '@playwright/test';
import mongoose, { Types } from 'mongoose';
import { hashPassword } from '../../src/lib/auth/password';
const uri = 'mongodb://127.0.0.1:27017/thirdeye_browser_test';
const password = 'browser-fixture-password';
let storeId: string;
test.beforeAll(async () => {
  await mongoose.connect(uri);
  const db = mongoose.connection.db!;
  // This database is exclusively for browser fixtures, distinct from both dev and API-test databases.
  for (const name of ['users', 'sessions', 'ratelimits', 'stores', 'storelayouts', 'promotionSpaces', 'promotionspaces', 'spacezones', 'spaceoffers', 'bookings', 'spacedaylocks']) await db.collection(name).deleteMany({});
  const ownerId = new Types.ObjectId(), companyId = new Types.ObjectId(), id = new Types.ObjectId(), zoneId = new Types.ObjectId(), spaceId = new Types.ObjectId(); storeId = String(id);
  const passwordHash = await hashPassword(password);
  await db.collection('users').insertMany([{ _id: ownerId, email: 'owner@browser.test', name: 'Owner', role: 'HYPERMARKET', passwordHash, isActive: true, mustChangePassword: false, failedLogins: 0, skills: [] }, { _id: companyId, email: 'company@browser.test', name: 'Company', role: 'COMPANY', passwordHash, isActive: true, mustChangePassword: false, failedLogins: 0, skills: [] }]);
  await db.collection('stores').insertOne({ _id: id, ownerId, name: 'Browser store', chain: 'Test', type: 'HYPERMARKET', isActive: true, address: { street: 'Test', city: 'Tunis', postalCode: '1000', country: 'TN' }, location: { type: 'Point', coordinates: [10, 36] }, openingHours: '08:00', contactEmail: 'owner@browser.test', contactPhone: '1234', photos: [] });
  await db.collection('spacezones').insertOne({ _id: zoneId, storeId: id, name: 'Zone', order: 0 });
  await db.collection('promotionspaces').insertOne({ _id: spaceId, storeId: id, zoneId, name: 'Stand réel', surfaceArea: 6, agentCapacity: 2, status: 'ACTIVE', allowedActivities: ['ANIMATION'], equipmentProvided: ['Wi-Fi'], photos: [] });
  await db.collection('spaceoffers').insertOne({ storeId: id, spaceId, title: 'Offre test', pricePerDay: 120, minDurationDays: 1, isPublished: true, restrictions: [] });
});
test.afterAll(() => mongoose.disconnect());

test('owner can build, publish, reopen and company can reserve', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', err => errors.push(err.message));
  expect((await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } })).ok()).toBeTruthy();
  await page.goto('/app/espaces');
  await expect(page.getByRole('heading', { name: 'Atelier du jumeau numérique' })).toBeVisible();
  await page.goto('/app/espaces/atelier');
  await expect(page.getByRole('heading', { name: 'Atelier du jumeau numérique' })).toBeVisible();
  await page.getByRole('button', { name: 'Rayonnage', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Rayonnage', exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Rayonnage', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Espace promotionnel', exact: true }).click();
  await page.getByLabel('Espace commercial associé', { exact: true }).selectOption({ label: 'Stand réel' });
  await page.getByLabel('Je confirme les dimensions réelles').check();
  await page.getByRole('button', { name: 'Enregistrer le brouillon', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Enregistré$/ }).first()).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Plan publié.' })).toBeVisible();
  await page.getByLabel('Nom', { exact: true }).fill('Brouillon privé');
  await page.getByRole('button', { name: 'Enregistrer le brouillon', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Enregistré$/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Brouillon privé', exact: true })).toBeVisible();
  const publicPlan = await page.request.get(`/api/marketplace/stores/${storeId}/layout`);
  expect((await publicPlan.json()).layout.objects[0].name).toBe('Stand réel');
  await page.screenshot({ path: 'test-results/twin-owner.png', fullPage: true });
  expect(errors).toEqual([]);
  await page.request.post('/api/auth/logout');
  expect((await page.request.post('/api/auth/login', { data: { email: 'company@browser.test', password } })).ok()).toBeTruthy();
  await page.goto('/app/explorer');
  await expect(page.getByRole('heading', { name: 'Explorer les magasins en 3D' })).toBeVisible();
  await page.getByRole('button', { name: /Stand réel.*Disponible/ }).first().click();
  await page.getByLabel('Offre de location', { exact: true }).selectOption({ index: 1 });
  await page.getByLabel('Activité', { exact: true }).selectOption('ANIMATION');
  await page.getByRole('button', { name: 'Demander une réservation', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Demande transmise.' })).toBeVisible();
  await page.screenshot({ path: 'test-results/twin-company.png', fullPage: true });
  expect(errors).toEqual([]);
});

test('SVG geometry requires review and unsafe SVG is rejected', async ({ page }) => {
  await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } });
  await page.goto('/app/espaces/atelier');
  await page.locator('#twin-upload').setInputFiles({ name: 'plan.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><line x1="20" y1="20" x2="80" y2="20"/></svg>') });
  await expect(page.getByRole('status').filter({ hasText: 'Géométrie SVG proposée.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publier', exact: true })).toBeDisabled();
  await page.locator('#twin-upload').setInputFiles({ name: 'unsafe.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><script>alert(1)</script><line x1="1" y1="1" x2="90" y2="90"/></svg>') });
  await expect(page.getByRole('status').filter({ hasText: 'SVG non pris en charge.' })).toBeVisible();
});


test('PDF page is rendered as a retained private calibration underlay', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', err => errors.push(err.message));
  await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } });
  await page.goto('/app/espaces/atelier');
  const content = '0 0 0 RG 2 w 20 20 160 160 re S';
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << >> >>', `<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
  let pdf = '%PDF-1.4\n'; const offsets = [0];
  for (const [i, object] of objects.entries()) { offsets.push(Buffer.byteLength(pdf)); pdf += `${i + 1} 0 obj\n${object}\nendobj\n`; }
  const xref = Buffer.byteLength(pdf); pdf += `xref\n0 5\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  await page.locator('#twin-upload').setInputFiles({ name: 'blueprint.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) });
  await expect(page.locator('svg image')).toHaveCount(1, { timeout: 30_000 });
  await expect(page.getByLabel('Je confirme les dimensions réelles')).not.toBeChecked();
  await page.getByRole('button', { name: 'Enregistrer le brouillon', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Enregistré$/ }).first()).toBeVisible();
  const own = await page.request.get('/api/stores/mine/layout');
  expect((await own.json()).draft.blueprint.sourceFormat).toBe('pdf');
  const published = await page.request.get(`/api/marketplace/stores/${storeId}/layout`);
  expect((await published.json()).layout.blueprint).toBeUndefined();
  expect(errors).toEqual([]);
});

test('drawn space creates a real commercial record and polygon edits undo correctly', async ({ page }) => {
  await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } });
  await page.goto('/app/espaces/atelier');
  await page.getByRole('button', { name: 'Espace promotionnel', exact: true }).first().click();
  await page.getByLabel('Nom', { exact: true }).fill('Nouveau stand');
  await page.getByLabel('Position X (m)', { exact: true }).fill('6');
  await page.getByLabel('Unité d’affichage', { exact: true }).selectOption('cm');
  await expect(page.getByLabel('Largeur (cm)', { exact: true }).last()).toHaveValue('300');
  await page.getByLabel('Unité d’affichage', { exact: true }).selectOption('m');
  await page.getByRole('button', { name: 'Créer l’espace commercial', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Espace commercial créé et associé.' })).toBeVisible();
  const spaces = await (await page.request.get('/api/spaces')).json();
  expect(spaces.some((space: { name: string }) => space.name === 'Nouveau stand')).toBe(true);
  await page.getByLabel('Outil de dessin', { exact: true }).selectOption('zone');
  await page.getByLabel('Tracer un polygone', { exact: true }).check();
  const svg = page.getByRole('img', { name: 'Plan du magasin en mètres', exact: true });
  const box = (await svg.boundingBox())!;
  for (const [x, y] of [[0.2, 0.4], [0.3, 0.4], [0.3, 0.6], [0.2, 0.6]]) await svg.click({ position: { x: box.width * x, y: box.height * y } });
  await page.getByRole('button', { name: 'Fermer le polygone', exact: true }).click();
  await expect(page.locator('svg polygon')).toHaveCount(1);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.locator('svg polygon')).toHaveCount(0);
  await page.getByRole('button', { name: 'Rétablir', exact: true }).click();
  await expect(page.locator('svg polygon')).toHaveCount(1);
});

test('company viewer remains usable on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.request.post('/api/auth/login', { data: { email: 'company@browser.test', password } });
  await page.goto('/app/explorer');
  await expect(page.getByRole('button', { name: /Stand réel.*(Disponible|En négociation)/ })).toBeVisible();
  await page.getByRole('button', { name: 'Plan 2D', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Plan du magasin en mètres', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/twin-mobile.png', fullPage: true });
});
