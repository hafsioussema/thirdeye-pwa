import { test, expect, type Page } from '@playwright/test';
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
test.beforeEach(async()=>{await mongoose.connection.db!.collection('ratelimits').deleteMany({});});

async function drawObject(page: Page, name: string) {
  const library = page.locator('.studio-disclosure').filter({ has: page.locator('summary', { hasText: 'Outils de dessin' }) });
  if (!(await library.getAttribute('open')) && !(await page.getByLabel('Outil de dessin', { exact: true }).isVisible())) await library.locator('summary').click();
  await page.getByLabel('Outil de dessin', { exact: true }).selectOption({ label: name });
  const canvas = page.getByRole('img', { name: 'Plan du magasin en mètres', exact: true });
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.45);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.55);
  await page.mouse.up();
}

test('owner can build, publish, reopen and company can reserve', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', err => errors.push(err.message));
  expect((await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } })).ok()).toBeTruthy();
  await page.goto('/app/espaces');
  await expect(page.getByRole('heading', { name: 'Atelier du jumeau numérique' })).toBeVisible();
  await page.goto('/app/espaces/atelier');
  await expect(page.locator('.twin-plan')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
  expect((await page.locator('.twin-plan').boundingBox())!.height).toBeGreaterThan(100);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(page.getByRole('heading', { name: 'Atelier du jumeau numérique' })).toBeVisible();
  await drawObject(page, 'Rayonnage');
  await expect(page.locator('.twin-plan [data-object]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.locator('.twin-plan [data-object]')).toHaveCount(0);
  await drawObject(page, 'Espace promotionnel');
  await page.getByLabel('Espace commercial associé', { exact: true }).selectOption({ label: 'Stand réel' });
  await page.locator('.studio-plan-settings > summary').click();
  await page.getByLabel('Je confirme les dimensions réelles').check();
  await page.getByRole('button', { name: 'Enregistrer le brouillon', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Enregistré$/ }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  await page.getByRole('dialog', { name: 'Vérification avant publication' }).getByRole('button', { name: 'Publier le plan', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Plan publié.' })).toBeVisible();
  await page.getByLabel('Nom', { exact: true }).fill('Brouillon privé');
  await page.getByRole('button', { name: 'Enregistrer le brouillon', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Enregistré$/ })).toBeVisible();
  await page.reload();
  // Labels are off by default, so read the saved name from the draft.
  expect((await (await page.request.get('/api/stores/mine/layout')).json()).draft.objects[0].name).toBe('Brouillon privé');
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
  await page.locator('.studio-import-card').filter({ hasText: 'plan.svg' }).getByRole('button', { name: 'Placer sur le plan', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Géométrie SVG proposée.' })).toBeVisible();
  await page.getByRole('button', { name: /^Publier/ }).click();
  const checklist = page.getByRole('dialog', { name: 'Vérification avant publication' });
  await expect(checklist.locator('[data-issue="unconfirmed"]').first()).toBeVisible();
  await expect(checklist.getByRole('button', { name: 'Publier le plan', exact: true })).toBeDisabled();
  await checklist.getByRole('button', { name: 'Fermer', exact: true }).click();
  await page.locator('#twin-upload').setInputFiles({ name: 'unsafe.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><script>alert(1)</script><line x1="1" y1="1" x2="90" y2="90"/></svg>') });
  await expect(page.getByRole('status').filter({ hasText: 'SVG non pris en charge.' })).toBeVisible();
});


test('PDF page is rendered as a retained private calibration underlay', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', err => errors.push(err.message));
  await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } });
  await page.goto('/app/espaces/atelier');
  const content = '0 0 0 RG 2 w 20 20 160 160 re S';
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << >> >>', `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 6 0 R /Resources << >> >>', `<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
  let pdf = '%PDF-1.4\n'; const offsets = [0];
  for (const [i, object] of objects.entries()) { offsets.push(Buffer.byteLength(pdf)); pdf += `${i + 1} 0 obj\n${object}\nendobj\n`; }
  const xref = Buffer.byteLength(pdf); pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  await page.locator('#twin-upload').setInputFiles({ name: 'blueprint.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) });
  const pdfCard = page.locator('.studio-import-card').filter({ hasText: 'blueprint.pdf' });
  await pdfCard.getByLabel('Page PDF à importer').fill('2', { timeout: 30_000 });
  await pdfCard.getByRole('button', { name: 'Charger la page', exact: true }).click();
  await expect(pdfCard.locator('.studio-import-format')).toContainText('Page 2');
  await pdfCard.getByRole('button', { name: 'Placer sur le plan', exact: true }).click();
  await expect(page.locator('svg image')).toHaveCount(1, { timeout: 30_000 });
  await expect(page.getByLabel('Je confirme les dimensions réelles')).not.toBeChecked();
  await page.getByRole('button', { name: 'Enregistrer le brouillon', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Enregistré$/ }).first()).toBeVisible();
  const own = await page.request.get('/api/stores/mine/layout');
  const ownPlan = await own.json();
  expect(ownPlan.draft.blueprint.sourceFormat).toBe('pdf');
  expect(ownPlan.draft.blueprint.page).toBe(2);
  const published = await page.request.get(`/api/marketplace/stores/${storeId}/layout`);
  expect((await published.json()).layout.blueprint).toBeUndefined();
  expect(errors).toEqual([]);
});

test('drawn space creates a real commercial record and polygon edits undo correctly', async ({ page }) => {
  await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } });
  await page.goto('/app/espaces/atelier');
  await drawObject(page, 'Espace promotionnel');
  await page.getByLabel('Nom', { exact: true }).fill('Nouveau stand');
  await page.locator('.studio-position > summary').click();
  await page.getByLabel('Position X (m)', { exact: true }).fill('6');
  await page.locator('#object-width').fill('3');
  await page.locator('.studio-plan-settings > summary').click();
  await page.getByLabel('Unité d’affichage', { exact: true }).selectOption('cm');
  await expect(page.locator('#object-width')).toHaveValue('300');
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
  await expect(page.locator('.twin-plan polygon')).toHaveCount(1);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.locator('.twin-plan polygon')).toHaveCount(0);
  await page.getByRole('button', { name: 'Rétablir', exact: true }).click();
  await expect(page.locator('.twin-plan polygon')).toHaveCount(1);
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

test('studio display switches, resizing and mobile inspector work without page scrolling', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
  await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } });
  await page.goto('/app/espaces');
  await expect(page.locator('.studio-store')).toContainText('Browser store');
  const canvas = page.locator('.twin-plan');
  await expect(canvas).toBeVisible();
  await drawObject(page, 'Espace promotionnel');
  const displayMenu = page.locator('.studio-display > summary');
  await expect(page.getByRole('switch', { name: 'Grille', exact: true })).not.toBeVisible();
  await displayMenu.click();
  await page.getByRole('switch', { name: 'Grille', exact: true }).uncheck();
  await expect(page.locator('.twin-stage')).not.toHaveClass(/has-grid/);
  await displayMenu.press('Enter');
  await expect(page.getByRole('switch', { name: 'Grille', exact: true })).not.toBeVisible();
  await displayMenu.press('Enter');
  await expect(page.getByRole('switch', { name: 'Grille', exact: true })).not.toBeChecked();
  await page.getByRole('switch', { name: 'Grille', exact: true }).check();
  // Labels start hidden so dense plans stay readable.
  await expect(page.getByRole('switch', { name: 'Étiquettes', exact: true })).not.toBeChecked();
  await expect(canvas.locator('[data-object] text')).toHaveCount(0);
  await page.getByRole('switch', { name: 'Étiquettes', exact: true }).check();
  await expect(canvas.locator('[data-object] text').first()).toBeVisible();
  await page.getByRole('switch', { name: 'Étiquettes', exact: true }).uncheck();
  await expect(canvas.locator('[data-object] text')).toHaveCount(0);
  await page.getByRole('switch', { name: 'Étiquettes', exact: true }).check();
  await page.getByRole('switch', { name: 'Mesures', exact: true }).check();
  await expect(canvas.locator('.studio-dimension-lines')).toBeVisible();
  const item = canvas.locator('[data-object]').last();
  await item.locator('rect').first().click();
  const before = await page.locator('#object-width').inputValue();
  const handle = (await item.locator('[data-resize]').last().boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + 24, handle.y + handle.height / 2 + 16);
  await page.mouse.up();
  await expect(page.locator('#object-width')).not.toHaveValue(before);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.locator('#object-width')).toHaveValue(before);
  await page.screenshot({ path: 'test-results/studio-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.twin-properties')).toBeVisible();
  await expect(page.locator('#object-name')).toBeInViewport();
  await expect(page.locator('#object-width')).toBeInViewport();
  await expect(page.locator('.studio-configure > summary')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Agrandir le panneau', exact: true }).click();
  await expect(page.locator('.twin-properties')).toHaveClass(/is-expanded/);
  await page.getByRole('button', { name: 'Réduire le panneau', exact: true }).click();
  await page.screenshot({ path: 'test-results/studio-phone.png', fullPage: true });
  await page.locator('.twin-properties').getByRole('button', { name: 'Fermer le panneau', exact: true }).click();
  await expect(page.locator('.twin-properties')).not.toBeVisible();
  await page.getByRole('button', { name: 'Outils', exact: true }).click();
  await expect(page.locator('.twin-tools')).toBeVisible();
  await expect(page.locator('.studio-footer')).toContainText('Modifications enregistrées sur cet appareil.');
  await page.goto('/offline/plans');
  await page.getByRole('button', { name: /Browser store.*Brouillon privé/ }).click();
  await expect(page.locator('.studio-offline .twin-plan')).toBeVisible();
  expect((await page.locator('.studio-offline .twin-plan').boundingBox())!.height).toBeGreaterThan(100);
});

test('editing dimensions keeps partial values out of the canvas and handles remain small', async ({ page }) => {
  await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } });
  await page.goto('/app/espaces');
  await expect(page.locator('.twin-plan')).toBeVisible();
  await drawObject(page, 'Espace promotionnel');
  const shape = page.locator('.twin-plan [data-object]').last().locator('rect').first();
  const originalWidth = await shape.getAttribute('width');
  const width = page.locator('#object-width');
  await width.fill('');
  await expect(width).toHaveValue('');
  await expect(shape).toHaveAttribute('width', originalWidth!);
  await width.fill('5');
  await page.locator('#object-depth').fill('2.5');
  await expect(shape).toHaveAttribute('width', '5');
  await expect(shape).toHaveAttribute('height', '2.5');
  await width.fill('500');
  await expect(shape).toHaveAttribute('width', '5');
  await width.press('Enter');
  await expect(width).toHaveValue('5');
  for (const action of [null, 'Agrandir', 'Réduire']) {
    if (action) await page.getByRole('button', { name: action, exact: true }).first().click();
    const marker = page.locator('.twin-plan [data-resize] circle').nth(1);
    await expect.poll(async () => (await marker.boundingBox())!.width).toBeLessThanOrEqual(10.5);
    await expect.poll(async () => (await marker.boundingBox())!.width).toBeGreaterThan(6);
  }
  const pointerHandle = page.locator('.twin-plan [data-resize]').last();
  const pointerBox = (await pointerHandle.boundingBox())!;
  await page.mouse.move(pointerBox.x + pointerBox.width / 2, pointerBox.y + pointerBox.height / 2);
  await page.mouse.down();
  await expect(page.locator('.twin-plan')).toBeFocused();
  expect(await pointerHandle.evaluate(node => getComputedStyle(node).outlineStyle)).toBe('none');
  await page.screenshot({ path: 'test-results/studio-corner-pressed.png' });
  await page.mouse.move(pointerBox.x + pointerBox.width / 2 + 20, pointerBox.y + pointerBox.height / 2 + 10);
  await expect(page.locator('.twin-plan')).toBeFocused();
  await page.mouse.up();
  const handle = page.locator('.twin-plan [data-resize]').first();
  await handle.focus();
  await page.keyboard.press('ArrowRight');
  const focusRing = handle.locator('.studio-handle-focus-ring');
  await expect(focusRing).toBeVisible();
  expect((await focusRing.boundingBox())!.width).toBeLessThan(20);
  await page.locator('.studio-plan-settings > summary').click();
  const viewBox = await page.locator('.twin-plan').getAttribute('viewBox');
  await page.locator('#layout-width').fill('');
  await expect(page.locator('.twin-plan')).toHaveAttribute('viewBox', viewBox!);
  await page.locator('#layout-width').fill('40');
  await page.locator('#layout-width').press('Tab');
  await expect(page.locator('#layout-width')).toHaveValue('40');
  await page.screenshot({ path: 'test-results/studio-dimensions.png', fullPage: true });
});

test('elements rotate with the handle, the degrees field, the button and R', async ({ page }) => {
  await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } });
  await page.goto('/app/espaces');
  await expect(page.locator('.twin-plan')).toBeVisible();
  await drawObject(page, 'Rayonnage');
  const shape = page.locator('.twin-plan [data-object]').last();
  const angle = async () => -Number(/rotate\((-?[\d.e-]+)\)/.exec((await shape.getAttribute('transform'))!)![1]);
  const field = page.locator('#object-rotation');
  const summary = page.locator('.studio-position > summary');
  if (!(await page.locator('.studio-position').getAttribute('open'))) await summary.click();
  await expect(field).toHaveValue('0');

  await page.locator('.twin-plan').focus();
  await page.keyboard.press('r');
  await expect(field).toHaveValue('90');
  await expect.poll(angle).toBeCloseTo(90);
  await page.keyboard.press('Shift+R');
  await expect(field).toHaveValue('0');
  await page.getByRole('button', { name: 'Pivoter de 90°' }).click();
  await expect(field).toHaveValue('90');
  await field.fill('270');
  await field.press('Enter');
  await expect(field).toHaveValue('-90');
  await expect.poll(angle).toBeCloseTo(-90);
  await field.fill('0');
  await field.press('Enter');

  // Drag the handle to the right of the element: the handle side now faces right (-90°, counter-clockwise positive).
  const rotate = page.getByRole('button', { name: 'Faire pivoter la sélection' });
  const hit = (await rotate.boundingBox())!;
  expect(hit.width).toBeGreaterThanOrEqual(43);
  const body = (await shape.locator('rect').first().boundingBox())!;
  const cx = body.x + body.width / 2, cy = body.y + body.height / 2;
  await page.mouse.move(hit.x + hit.width / 2, hit.y + hit.height / 2);
  await page.mouse.down();
  await page.mouse.move(cx + 60, cy + 3, { steps: 4 });
  await page.mouse.up();
  await expect(field).toHaveValue('-90');
  await expect.poll(async () => { const b = (await rotate.boundingBox())!; return b.x + b.width / 2 > cx + 20; }).toBe(true);
  await page.keyboard.press('Control+z');
  await expect(field).toHaveValue('0');

  await rotate.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(field).toHaveValue('15');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(field).toHaveValue('14');

  await page.getByLabel('Objet verrouillé').check();
  await expect(page.getByRole('button', { name: 'Pivoter de 90°' })).toBeDisabled();
  await expect(rotate).toHaveCount(0);
  await page.locator('.twin-plan').focus();
  await page.keyboard.press('r');
  await expect(field).toHaveValue('14');
});

test('leaving the studio restores the app shell on desktop and mobile', async ({ page }) => {
  await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } });
  await page.goto('/app');
  const header = page.locator('.app-shell > div > header');
  const sidebar = page.locator('.app-shell > aside');
  const main = page.locator('.app-shell #main');
  const navigation = page.getByRole('navigation', { name: 'Navigation', exact: true });
  await expect(header).toBeVisible();
  const normalSidebarWidth = (await sidebar.boundingBox())!.width;
  const normalPadding = await main.evaluate(node => getComputedStyle(node).paddingInlineStart);
  for (const destination of ['/app', '/app/reservations', '/app/paiements']) {
    await navigation.locator('a[href="/app/espaces"]').click();
    await expect(page.locator('.twin-plan').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
    await expect(header.locator('.studio-header').filter({ visible: true })).toBeVisible();
    await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(normalSidebarWidth);
    expect(await navigation.locator('a').evaluateAll(links => links.map(link => getComputedStyle(link).order))).toEqual(['0', '0', '0', '0']);
    await expect(header.getByRole('button', { name: 'Rechercher', exact: true })).toBeVisible();
    await expect(header.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible();
    await navigation.locator(`a[href="${destination}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${destination}$`),{timeout:20000});
    await expect(header).toBeVisible();
    await expect(header.locator('.studio-header').filter({ visible: true })).toHaveCount(0);
    await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(normalSidebarWidth);
    await expect.poll(() => main.evaluate(node => getComputedStyle(node).paddingInlineStart)).toBe(normalPadding);
    expect(await page.evaluate(() => getComputedStyle(document.body).overflowY)).not.toBe('hidden');
  }
  await page.screenshot({ path: 'test-results/studio-navigation-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const bottomNav = page.locator('.app-shell > nav');
  await bottomNav.locator('a[href="/app/espaces"]').click();
  await expect(page.locator('.twin-plan').filter({ visible: true })).toBeVisible({ timeout: 20_000 });
  // Next's development badge overlaps the first mobile tab; exercise the real link with the keyboard.
  await bottomNav.locator('a[href="/app"]').press('Enter');
  await expect(page).toHaveURL(/\/app$/);
  await expect(header).toBeVisible();
  await expect.poll(() => main.evaluate(node => parseFloat(getComputedStyle(node).paddingInlineStart))).toBeGreaterThan(0);
  expect(await page.evaluate(() => getComputedStyle(document.body).overflowY)).not.toBe('hidden');
  await page.screenshot({ path: 'test-results/studio-navigation-phone.png', fullPage: true });
});

test('studio actions share the app header while search and notifications stay in place', async ({ page }) => {
  await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } });
  await page.goto('/app');
  const header = page.locator('.app-shell > div > header');
  const search = header.getByRole('button', { name: 'Rechercher', exact: true });
  const notifications = header.getByRole('button', { name: 'Notifications', exact: true });
  const searchPosition = (await search.boundingBox())!;
  const searchX = searchPosition.x;
  const notificationsPosition = (await notifications.boundingBox())!;
  const notificationsX = notificationsPosition.x;
  await page.getByRole('navigation', { name: 'Navigation', exact: true }).locator('a[href="/app/espaces"]').click();
  await expect(header.locator('.studio-store')).toContainText('Browser store', { timeout: 20_000 });
  await expect(header.getByRole('button', { name: 'Publier', exact: true })).toBeVisible();
  await expect(page.locator('#main .studio-header').filter({ visible: true })).toHaveCount(0);
  expect((await search.boundingBox())!.x).toBe(searchX);
  expect((await search.boundingBox())!.y).toBe(searchPosition.y);
  expect((await notifications.boundingBox())!.x).toBe(notificationsX);
  expect((await notifications.boundingBox())!.y).toBe(notificationsPosition.y);
  await page.screenshot({ path: 'test-results/studio-shared-header-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(search).toBeVisible();
  await expect(notifications).toBeVisible();
  await expect(header.getByRole('button', { name: 'Publier', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/studio-shared-header-phone.png' });
  await page.locator('.app-shell > nav a[href="/app"]').press('Enter');
  await expect(header.locator('.studio-header').filter({ visible: true })).toHaveCount(0);
  await expect(search).toBeVisible();
  await expect(notifications).toBeVisible();
});


test('import library stages files, supports canvas drops, and survives reloads', async ({ page }) => {
  await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } });
  await page.goto('/app/espaces');
  await expect(page.locator('.twin-plan')).toBeVisible();
  const svg = (name: string) => ({ name, mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><line x1="15" y1="15" x2="85" y2="15"/></svg>') });
  await page.locator('#twin-upload').setInputFiles(svg('library-first.svg'));
  const first = page.locator('.studio-import-card').filter({ hasText: 'library-first.svg' });
  await expect(first).toBeVisible();
  const previousObjects = await page.locator('.twin-plan [data-object]').count();
  await first.dragTo(page.locator('.twin-plan'));
  await expect(page.locator('.twin-plan [data-object]')).toHaveCount(previousObjects + 1);
  await first.dragTo(page.locator('.studio-canvas-toolbar'));
  await expect(page.locator('.twin-plan [data-object]')).toHaveCount(previousObjects + 1);
  const png = await page.evaluate(() => { const image = document.createElement('canvas'); image.width = 200; image.height = 120; const context = image.getContext('2d')!; context.fillStyle = 'gray'; context.fillRect(0, 0, 200, 120); return image.toDataURL('image/png'); });
  await page.locator('#twin-upload').setInputFiles({ name: 'library-image.png', mimeType: 'image/png', buffer: Buffer.from(png.split(',')[1], 'base64') });
  const imageCard = page.locator('.studio-import-card').filter({ hasText: 'library-image.png' });
  await imageCard.getByRole('button', { name: 'Placer sur le plan', exact: true }).press('Enter');
  await expect(page.locator('.twin-plan image')).toHaveAttribute('href', png);
  // The store takes the plan's proportions (200 x 120 px), so the image is not stretched.
  const placed = page.locator('.twin-plan image');
  expect(Number(await placed.getAttribute('height')) / Number(await placed.getAttribute('width'))).toBeCloseTo(0.6, 2);
  await page.locator('#twin-upload').setInputFiles(svg('library-second.svg'));
  await expect(page.locator('.studio-import-card').filter({ hasText: 'library-second.svg' })).toBeVisible();
  await expect(page.locator('.studio-footer')).toContainText('Modifications enregistrées sur cet appareil.');
  await page.reload();
  await expect(page.locator('.studio-import-card').filter({ hasText: 'library-first.svg' })).toBeVisible();
  await expect(page.locator('.studio-import-card').filter({ hasText: 'library-second.svg' })).toBeVisible();
  await expect(page.locator('.studio-import-card').filter({ hasText: 'library-image.png' })).toBeVisible();
  await page.screenshot({ path: 'test-results/studio-import-library.png' });
});

test('3D object library supports drops and customization', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  expect((await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } })).ok()).toBeTruthy();
  await page.goto('/app/espaces');
  await expect(page.locator('.twin-plan')).toBeVisible();
  await expect(page.locator('.studio-library')).toHaveAttribute('open', '');
  const before = await page.locator('.twin-plan [data-object]').count();
  await page.locator('[data-library-type="fridge"]').dragTo(page.locator('.twin-plan'));
  await expect(page.locator('.twin-plan [data-object]')).toHaveCount(before + 1);
  await page.locator('#object-name').fill('Réfrigérateur personnalisé');
  await page.locator('#object-width').fill('3');
  await page.locator('#object-width').press('Tab');
  await expect(page.locator('#object-width')).toHaveValue('3');
  await page.getByRole('button', { name: 'Perspective 3D', exact: true }).click();
  await expect(page.locator('.twin-scene canvas')).toBeVisible();
  await page.locator('[data-library-type="checkout"]').dragTo(page.locator('.twin-scene canvas'));
  await expect(page.locator('#object-name')).toHaveValue('Caisse');
  await page.getByRole('button', { name: 'Plan 2D', exact: true }).click();
  await expect(page.locator('.twin-plan [data-object]')).toHaveCount(before + 2);
  await page.locator('[data-library-type="pallet"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.twin-plan [data-object]')).toHaveCount(before + 3);
  await page.screenshot({ path: 'test-results/studio-object-library.png' });
  expect(errors).toEqual([]);
});

test('Phase 3 stand status, publish checklist, library search and asset management', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  expect((await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } })).ok()).toBeTruthy();
  await page.goto('/app/espaces/atelier');
  await page.locator('#library-search').fill('refrige');
  await expect(page.locator('[data-library-type="fridge"]')).toBeVisible();
  await expect(page.locator('[data-library-type="wall"]')).toHaveCount(0);
  await expect(page.locator('[data-library-type="fridge"]')).toContainText('2 × 0,9 × 2 m');
  await page.locator('#library-search').fill('');
  await page.locator('#library-category').selectOption('structure');
  await expect(page.locator('[data-library-type="wall"]')).toBeVisible();
  await expect(page.locator('[data-library-type="fridge"]')).toHaveCount(0);
  await page.locator('#library-category').selectOption('promotion');
  const before = await page.locator('.twin-plan [data-object]').count();
  await page.locator('[data-library-type="stand"]').click();
  await expect(page.locator('.twin-plan [data-object]')).toHaveCount(before + 1);
  const badge = page.locator('.studio-commercial-badge');
  await expect(badge).toHaveAttribute('data-stand-status', 'unlinked');

  await page.getByRole('button', { name: /^Publier/ }).click();
  const checklist = page.getByRole('dialog', { name: 'Vérification avant publication' });
  const unlinked = checklist.locator('[data-issue="standUnlinked"]').last();
  await expect(unlinked).toHaveAttribute('data-blocking', 'false');
  await unlinked.getByRole('button', { name: 'Corriger' }).click();
  await expect(checklist).toBeHidden();
  await expect(page.locator('#linked-space')).toBeFocused();
  await page.locator('#linked-space').selectOption({ index: 1 });
  await expect(badge).not.toHaveAttribute('data-stand-status', 'unlinked');
  const status = await badge.getAttribute('data-stand-status');
  await expect(badge).toContainText({ noOffer: 'Sans offre', unpublished: 'Non publié', published: 'Publié' }[status as 'published']);

  const svg = { name: 'phase3.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><line x1="15" y1="15" x2="85" y2="15"/></svg>') };
  await page.locator('#twin-upload').setInputFiles(svg);
  const card = page.locator('.studio-import-card').filter({ hasText: 'phase3.svg' });
  await card.getByRole('button', { name: 'Renommer : phase3.svg' }).click();
  await card.getByLabel('Nom du fichier').fill('Plan renommé');
  await card.getByRole('button', { name: 'Enregistrer le nom', exact: true }).click();
  const renamed = page.locator('.studio-import-card').filter({ hasText: 'Plan renommé' });
  await expect(renamed).toBeVisible();
  await expect(page.locator('.studio-footer')).toContainText('Modifications enregistrées sur cet appareil.');
  await page.reload();
  await page.getByRole('button', { name: 'Restaurer', exact: true }).click();
  await expect(renamed).toBeVisible();
  await renamed.getByRole('button', { name: 'Retirer : Plan renommé' }).click();
  await page.getByRole('alertdialog', { name: 'Retirer ce fichier ?' }).getByRole('button', { name: 'Retirer', exact: true }).click();
  await expect(renamed).toHaveCount(0);

  await page.locator('.twin-plan [data-object]').last().click();
  if ((await page.locator('.studio-configure').getAttribute('open')) === null) await page.locator('.studio-configure > summary').click();
  await page.locator('.studio-commercial').getByRole('link', { name: status === 'noOffer' ? 'Créer l’offre' : 'Voir l’offre', exact: true }).click();
  await expect(page).toHaveURL(/offer=/);
  await expect(page.getByRole('dialog', { name: status === 'noOffer' ? 'Créer une offre' : 'Modifier l’offre' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Annuler', exact: true }).click();
  expect(errors).toEqual([]);
});

test('Phase 1 owner maintenance and company negotiation calendar', async ({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.request.post('/api/auth/login',{data:{email:'owner@browser.test',password}});
 const zones=await (await page.request.get('/api/spaces/zones')).json();
 const create=await page.request.post('/api/spaces',{data:{zoneId:zones[0].id,name:'Phase 1 stand',surfaceArea:6,agentCapacity:2,allowedActivities:['ANIMATION'],equipmentProvided:['Wi-Fi']}});expect(create.ok()).toBeTruthy();const space=await create.json();
 await page.goto('/app/espaces?view=inventory');
 const card=page.locator(`#space-${space.id}`);await card.getByRole('button',{name:'Détails et modification'}).click();
 let modal=page.getByRole('dialog');await modal.getByLabel('Nom',{exact:true}).fill('Phase 1 edited');expect(await modal.locator('input,select,textarea').evaluateAll(elements=>elements.map(e=>e as HTMLInputElement).filter(e=>!e.validity.valid).map(e=>({name:e.name,message:e.validationMessage,value:e.value})))).toEqual([]);await modal.getByRole('button',{name:'Enregistrer',exact:true}).click();await expect(modal).not.toBeVisible();
 await page.reload();await expect(card).toContainText('Phase 1 edited');
 await page.getByRole('button',{name:'Créer une offre',exact:true}).click();modal=page.getByRole('dialog');
 await modal.getByLabel('Espace commercial',{exact:true}).selectOption(space.id);await modal.getByLabel('Titre',{exact:true}).fill('Phase 1 offer');await modal.getByLabel('Prix par jour en TND',{exact:true}).fill('100');await modal.getByLabel('Publiée',{exact:true}).check();await modal.getByRole('button',{name:'Enregistrer',exact:true}).click();await expect(modal).not.toBeVisible();
 const offerCard=page.getByRole('article').filter({has:page.getByRole('heading',{name:'Phase 1 offer',exact:true})});await offerCard.getByRole('button',{name:'Modifier l’offre'}).click();modal=page.getByRole('dialog');await modal.getByLabel('Prix par jour en TND',{exact:true}).fill('125');await modal.getByRole('button',{name:'Enregistrer',exact:true}).click();await expect(offerCard).toContainText('125');
 const offers=await (await page.request.get('/api/marketplace/offers')).json();const offer=offers.find((o:{title:string})=>o.title==='Phase 1 offer');expect(offer.pricePerDay).toBe(125);
 await page.goto('about:blank');await page.request.post('/api/auth/logout');await page.request.post('/api/auth/login',{data:{email:'company@browser.test',password}});
 const start=new Date();start.setUTCDate(start.getUTCDate()+2);const end=new Date(start);end.setUTCDate(end.getUTCDate()+2);const startsAt=start.toISOString().slice(0,10),endsAt=end.toISOString().slice(0,10);
 const r=await page.request.post('/api/bookings',{data:{spaceId:space.id,offerId:offer.id,startsAt,endsAt,proposedDailyRate:125,activityType:'ANIMATION'}});expect(r.ok()).toBeTruthy();const booking=await r.json();
 await page.goto('about:blank');await page.request.post('/api/auth/logout');await page.request.post('/api/auth/login',{data:{email:'owner@browser.test',password}});
 await page.goto('/app/reservations');await expect(page.getByText('Browser store / Phase 1 edited',{exact:true})).toBeVisible();await expect(page.locator(`[data-booking="${booking.id}"]`).getByText('Entreprise: Company',{exact:false})).toBeVisible();
 const counter=await page.request.patch(`/api/bookings/${booking.id}/respond`,{data:{action:'COUNTER',counterDailyRate:130,message:'Adjusted price'}});expect(counter.ok()).toBeTruthy();
 await page.goto('about:blank');await page.request.post('/api/auth/logout');await page.request.post('/api/auth/login',{data:{email:'company@browser.test',password}});
 await page.goto('/app/reservations');await page.locator(`[data-booking="${booking.id}"]`).getByRole('button',{name:/Accepter/}).click();await expect(page.locator(`[data-booking="${booking.id}"]`).getByText('Confirmée',{exact:true})).toBeVisible();
 await page.getByLabel('Espace commercial',{exact:true}).selectOption(space.id);await expect(page.locator(`[data-calendar-day="${startsAt}"]`)).toHaveAttribute('aria-label',new RegExp('Occupé'));
 const final=await (await page.request.get('/api/bookings')).json();expect(final.find((b:{id:string})=>b.id===booking.id).totalPrice).toBe(390);
 await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
 await page.goto('about:blank');await page.request.post('/api/auth/logout');await page.request.post('/api/auth/login',{data:{email:'owner@browser.test',password}});await page.goto('/app/espaces?view=inventory');await offerCard.getByRole('button',{name:'Archiver l’offre'}).click();await page.getByRole('dialog').getByRole('button',{name:'Confirmer'}).click();await expect(offerCard).toContainText('Archivée');expect((await (await page.request.get('/api/marketplace/offers')).json()).some((o:{id:string})=>o.id===offer.id)).toBe(false);
 await page.screenshot({path:'test-results/phase1-mobile.png',fullPage:true});expect(errors).toEqual([]);
});

test('company calendar recovers from errors and selects a cross-month range on mobile',async({page})=>{
 const db=mongoose.connection.db!,space=await db.collection('promotionspaces').findOne({storeId:new Types.ObjectId(storeId),name:'Stand réel'});
 const {emptyLayout,makeObject}=await import('../../src/lib/layouts/schema');
 const board={...emptyLayout(),calibrated:true,objects:[{...makeObject('stand','calendar-fixture','Stand réel'),width:3,depth:2,linkedSpaceId:String(space!._id)}]};
 await db.collection('storelayouts').updateOne({storeId:new Types.ObjectId(storeId)},{$set:{revision:1,draft:board,published:board}},{upsert:true});

 await page.request.post('/api/auth/login',{data:{email:'company@browser.test',password}});
 await page.goto('/app/explorer');
 await page.route('**/api/bookings/calendar?spaceId=*',async route=>{await route.fulfill({status:503,contentType:'application/json',body:'{}'});await page.unroute('**/api/bookings/calendar?spaceId=*');});
 await page.getByRole('button',{name:/Stand réel.*(Disponible|En négociation)/}).click();
 const calendar=page.getByRole('region',{name:'Calendrier des disponibilités'});
 await expect(calendar.getByRole('alert')).toContainText('Une erreur');await calendar.getByRole('button',{name:'Réessayer'}).click();await expect(calendar.getByRole('alert')).not.toBeVisible();
 const now=new Date();const first=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,1)).toISOString().slice(0,10),last=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+2,2)).toISOString().slice(0,10);
 await calendar.getByRole('button',{name:'Mois suivant'}).click();await expect(calendar.locator(`[data-calendar-day="${first}"]`)).toBeEnabled();await calendar.locator(`[data-calendar-day="${first}"]`).press('Enter');await calendar.getByRole('button',{name:'Mois suivant'}).click();await expect(calendar.getByRole('heading',{name:new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${last}T00:00:00Z`)),exact:true})).toBeVisible();await expect(calendar.locator(`[data-calendar-day="${last}"]`)).toBeVisible();await calendar.locator(`[data-calendar-day="${last}"]`).click();
 await expect(page.locator('#explore-start')).toHaveValue(first);await expect(page.locator('#explore-end')).toHaveValue(last);
 await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const bounds=await page.locator(`[data-calendar-day="${last}"]`).boundingBox();expect(bounds!.width).toBeGreaterThanOrEqual(44);expect(bounds!.height).toBeGreaterThanOrEqual(44);
});

test('Phase 2 search pagination inbox and photos work in the UI',async({page})=>{
 const db=mongoose.connection.db!,owner=await db.collection('users').findOne({email:'owner@browser.test'}),company=await db.collection('users').findOne({email:'company@browser.test'}),space=await db.collection('promotionspaces').findOne({storeId:new Types.ObjectId(storeId),name:'Stand réel'});
 const rows=Array.from({length:125},()=>({_id:new Types.ObjectId(),storeId:new Types.ObjectId(storeId),spaceId:space!._id,companyId:company!._id,startsAt:new Date('2033-01-01'),endsAt:new Date('2033-01-03'),proposedDailyRate:100,totalPrice:300,activityType:'ANIMATION',status:'CANCELLED',negotiation:[],createdAt:new Date(),updatedAt:new Date()}));
 await db.collection('bookings').deleteMany({storeId:new Types.ObjectId(storeId)});await db.collection('bookings').insertMany(rows);
 const id=rows[124]._id;await db.collection('bookings').updateOne({_id:id},{$set:{notifications:[{eventId:`${id}:1`,recipientId:owner!._id,kind:'created',createdAt:new Date(),readAt:null}]}});
 expect((await page.request.post('/api/auth/login',{data:{email:'owner@browser.test',password}})).ok()).toBe(true);
 await page.goto('/app/reservations');await expect(page.getByRole('status').filter({hasText:'125 résultats'})).toBeVisible();await page.getByRole('button',{name:'Suivant',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Page 2 sur 7'})).toBeVisible();
 await page.locator('#filter-search').fill(id.toString().slice(-6));await page.locator('form').filter({has:page.locator('#filter-search')}).getByRole('button',{name:'Rechercher',exact:true}).click();await expect(page.locator('[data-booking]')).toHaveCount(1);await expect(page.locator(`[data-booking="${id}"]`)).toBeVisible();await page.getByRole('button',{name:'Annulées',exact:true}).click();await expect(page.locator('[data-booking]')).toHaveCount(1);
 await page.getByRole('button',{name:'Notifications',exact:true}).click();await page.getByRole('button',{name:'Marquer comme lue'}).click();await expect(page.getByText('Lue',{exact:true})).toBeVisible();expect((await (await page.request.get('/api/notifications')).json()).find((n:{eventId:string})=>n.eventId===`${id}:1`).readAt).toBeTruthy();await page.getByRole('button',{name:'Fermer',exact:true}).click();
 await page.goto('/app/espaces?view=inventory');await page.getByRole('button',{name:'Ajouter un stand',exact:true}).click();await page.locator('#stand-name').fill('Photo UI space');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');await page.locator('#new-space-photos').setInputFiles({name:'photo.png',mimeType:'image/png',buffer:png});
 const photoUploaded=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/photos'),{timeout:30000});await page.locator('form').filter({has:page.locator('#stand-name')}).getByRole('button',{name:'Enregistrer',exact:true}).click();expect((await photoUploaded).ok()).toBe(true);const card=page.locator('[id^="space-"]').filter({has:page.getByRole('heading',{name:'Photo UI space',exact:true})});await expect(card).toBeVisible();await card.getByRole('button',{name:'Détails et modification'}).click();const modal=page.getByRole('dialog');await expect(modal.getByRole('img',{name:'Photo de l’espace commercial'})).toBeVisible();await modal.getByRole('button',{name:'Retirer la photo'}).click();await expect(modal.getByRole('img')).toHaveCount(0);await modal.getByRole('button',{name:'Annuler',exact:true}).click();
 await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.goto('about:blank');await page.request.post('/api/auth/logout');await page.request.post('/api/auth/login',{data:{email:'company@browser.test',password}});await page.goto('/app/explorer');await page.locator('summary').filter({hasText:'Rechercher une offre'}).click();await page.locator('#market-city').fill('Tunis');await page.locator('#market-minSurface').fill('5');await page.locator('form').filter({has:page.locator('#market-city')}).getByRole('button',{name:'Rechercher',exact:true}).click();await expect(page.getByRole('article').filter({hasText:'Offre test'})).toBeVisible();
});

test('Phase 4 mobile pages have no overflow and keep 44px touch targets', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const audit = () => page.evaluate(() => {
    const small = [...document.querySelectorAll<HTMLElement>('button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button]')].filter(el => {
      const r = el.getBoundingClientRect(), style = getComputedStyle(el);
      if (!r.width || !r.height || style.visibility === 'hidden' || el.closest('[hidden], .sr-only, p, li > small') || (el.tagName === 'INPUT' && ['checkbox', 'radio'].includes((el as HTMLInputElement).type) && el.closest('label'))) return false;
      return r.width < 44 - 0.5 || r.height < 44 - 0.5;
    }).map(el => `${el.tagName.toLowerCase()}:${(el.getAttribute('aria-label') || el.textContent || el.id).trim().slice(0, 30)}:${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);
    return { overflow: document.documentElement.scrollWidth > innerWidth + 1, small: [...new Set(small)] };
  });
  const results: Record<string, unknown> = {};
  for (const [email, paths] of [['owner@browser.test', ['/app/espaces?view=inventory', '/app/reservations', '/app/espaces/atelier']], ['company@browser.test', ['/app/explorer', '/app/reservations']]] as const) {
    await page.request.post('/api/auth/logout');
    expect((await page.request.post('/api/auth/login', { data: { email, password } })).ok()).toBeTruthy();
    for (const path of paths) { await page.goto(path); await page.waitForLoadState('networkidle'); results[`${email.split('@')[0]} ${path}`] = await audit(); }
  }
  for (const [path, value] of Object.entries(results) as Array<[string, { overflow: boolean; small: string[] }]>) { expect(value.overflow, path).toBe(false); expect(value.small, path).toEqual([]); }
});

test('Phase 4 publish checklist works from the keyboard', async ({ page }) => {
  expect((await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } })).ok()).toBeTruthy();
  await page.goto('/app/espaces/atelier');
  const publish = page.getByRole('button', { name: 'Publier', exact: true });
  await publish.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Vérification avant publication' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Tab');
  expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(publish).toBeFocused();
});

test('Phase 4 dense studio survives view switching, edits, undo and delete', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  expect((await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } })).ok()).toBeTruthy();
  const current = await (await page.request.get('/api/stores/mine/layout')).json();
  const objects = Array.from({ length: 400 }, (_, i) => ({ id: `dense-${i}`, type: i % 2 ? 'shelf' : 'display', name: `Rayon ${i}`, x: (i % 25) * 1.6 - 19, z: Math.floor(i / 25) * 1.6 - 12, width: 1, depth: 0.6, height: 1.8, rotation: 0, locked: false, visible: true, visibility: 'company', provenance: 'manual' }));
  const saved = await page.request.put('/api/stores/mine/layout', { data: { revision: current.revision, layout: { ...current.draft, width: 44, depth: 30, objects } } });
  expect(saved.ok()).toBeTruthy();
  await page.goto('/app/espaces/atelier');
  await expect(page.locator('.twin-plan [data-object]')).toHaveCount(400);
  const timings: number[] = [];
  for (let i = 0; i < 4; i++) {
    const start = Date.now();
    await page.getByRole('button', { name: 'Perspective 3D', exact: true }).click();
    await expect(page.locator('.twin-scene canvas')).toBeVisible();
    await page.getByRole('button', { name: 'Plan 2D', exact: true }).click();
    await expect(page.locator('.twin-plan [data-object]')).toHaveCount(400);
    timings.push(Date.now() - start);
  }
  await page.locator('[data-library-type="stand"]').click();
  await expect(page.locator('.twin-plan [data-object]')).toHaveCount(401);
  await page.locator('#object-width').fill('2'); await page.locator('#object-width').press('Tab');
  await page.getByRole('button', { name: 'Annuler', exact: true }).first().click();
  await page.getByRole('button', { name: 'Annuler', exact: true }).first().click();
  await expect(page.locator('.twin-plan [data-object]')).toHaveCount(400);
  await page.getByRole('button', { name: 'Rétablir', exact: true }).first().click();
  await expect(page.locator('.twin-plan [data-object]')).toHaveCount(401);
  await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(page.locator('.twin-plan [data-object]')).toHaveCount(400);
  await expect(page.locator('.studio-footer')).toContainText('Modifications enregistrées sur cet appareil.');
  test.info().annotations.push({ type: 'switch-ms', description: timings.join(',') });
  console.log(`dense 2D/3D round trips ms: ${timings.join(',')}`);
  expect(errors).toEqual([]);
});

test('Phase 4 counter-offers accept round prices and studio deletions use the themed dialog', async ({ page }) => {
  const db = mongoose.connection.db!;
  const owner = await db.collection('users').findOne({ email: 'owner@browser.test' }), company = await db.collection('users').findOne({ email: 'company@browser.test' });
  const space = await db.collection('promotionspaces').findOne({ name: 'Stand réel' });
  const bookingId = new Types.ObjectId();
  await db.collection('bookings').insertOne({ _id: bookingId, storeId: new Types.ObjectId(storeId), spaceId: space!._id, companyId: company!._id, startsAt: new Date('2031-09-10'), endsAt: new Date('2031-09-12'), proposedDailyRate: 120, totalPrice: 360, activityType: 'ANIMATION', status: 'PENDING', notifications: [{ eventId: `${bookingId}:1`, recipientId: owner!._id, kind: 'created', createdAt: new Date(), readAt: null }], negotiation: [{ senderId: company!._id, role: 'COMPANY', message: 'Demande', proposedDailyRate: 120, createdAt: new Date() }], createdAt: new Date(), updatedAt: new Date() });
  expect((await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } })).ok()).toBeTruthy();
  // A newer space is listed first; the booking link must still open the booked space's calendar.
  await db.collection('promotionspaces').insertOne({ storeId: new Types.ObjectId(storeId), zoneId: space!.zoneId, name: 'Espace plus récent', surfaceArea: 4, agentCapacity: 1, status: 'ACTIVE', allowedActivities: ['ANIMATION'], equipmentProvided: [], photos: [], createdAt: new Date(), updatedAt: new Date() });
  await page.goto(`/app/reservations?booking=${bookingId}`);
  await expect(page.locator('#calendar-space')).toHaveValue(String(space!._id));
  await page.getByRole('button', { name: 'Contre-offre (0/6)' }).first().click();
  const rate = page.locator('#counter-rate');
  for (const value of ['120', '150', '137.5']) { await rate.fill(value); expect(await rate.evaluate(el => (el as HTMLInputElement).checkValidity()), value).toBe(true); }
  await rate.fill('150');
  await page.getByPlaceholder(/Proposition ajustée/).fill('Tarif week-end');
  await page.getByRole('button', { name: 'Transmettre la contre-offre' }).click();
  await expect.poll(async () => (await db.collection('bookings').findOne({ _id: bookingId }))!.proposedDailyRate).toBe(150);
  expect((await db.collection('bookings').findOne({ _id: bookingId }))!.totalPrice).toBe(450);

  await page.goto('/app/espaces/atelier');
  await page.locator('[data-library-type="shelf"]').click();
  const count = await page.locator('.twin-plan [data-object]').count();
  await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Supprimer les objets sélectionnés ?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Annuler', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('.twin-plan [data-object]')).toHaveCount(count);
  await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await dialog.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(page.locator('.twin-plan [data-object]')).toHaveCount(count - 1);
});

test('Plan analysis places detected elements and suggests stand spots', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  expect((await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } })).ok()).toBeTruthy();
  const current = await (await page.request.get('/api/stores/mine/layout')).json();
  expect((await page.request.put('/api/stores/mine/layout', { data: { revision: current.revision, layout: { ...current.draft, width: 32, depth: 22, objects: [], blueprint: undefined } } })).ok()).toBeTruthy();
  // This scenario checks the rules detector on a hand-drawn plan, so the installed model is kept out of it.
  await page.route('**/vendor/plan-detector-v2/plan-detector.onnx', route => route.fulfill({ status: 404, body: '' }));
  await page.goto('/app/espaces/atelier');
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 440;
    const g = c.getContext('2d')!; g.fillStyle = 'white'; g.fillRect(0, 0, 640, 440); g.fillStyle = 'black';
    const box = (x: number, y: number, w: number, h: number) => { g.fillRect(x, y, w, 1); g.fillRect(x, y + h - 1, w, 1); g.fillRect(x, y, 1, h); g.fillRect(x + w - 1, y, 1, h); };
    g.fillRect(0, 0, 640, 6); g.fillRect(0, 434, 260, 6); g.fillRect(320, 434, 320, 6); g.fillRect(0, 0, 6, 440); g.fillRect(634, 0, 6, 440);
    g.fillRect(300, 200, 16, 16);
    for (const y of [100, 140, 180]) box(100, y, 100, 20);
    for (const x of [100, 140, 180, 220]) box(x, 300, 30, 20);
    return c.toDataURL('image/png');
  });
  await page.locator('#twin-upload').setInputFiles({ name: 'magasin.png', mimeType: 'image/png', buffer: Buffer.from(png.split(',')[1], 'base64') });
  await page.locator('.studio-import-card').filter({ hasText: 'magasin.png' }).getByRole('button', { name: 'Placer sur le plan', exact: true }).click();
  await page.getByRole('button', { name: 'Analyser le plan', exact: true }).click();
  await expect.poll(() => page.locator('.twin-plan [data-object^="scan:"]').count()).toBeGreaterThanOrEqual(10);
  await expect(page.getByRole('status').filter({ hasText: /éléments détectés/ }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  const checklist = page.getByRole('dialog', { name: 'Vérification avant publication' });
  await expect(checklist.locator('[data-issue="unconfirmed"]').first()).toBeVisible();
  await expect(checklist.getByRole('button', { name: 'Publier le plan', exact: true })).toBeDisabled();
  await checklist.getByRole('button', { name: 'Fermer', exact: true }).click();

  await page.locator('.studio-display > summary').click();
  await page.getByRole('switch', { name: 'Étiquettes', exact: true }).check();
  await page.locator('.studio-display > summary').click();
  await page.locator('.twin-plan [data-object^="scan:"]').filter({ hasText: 'Rayonnage 1' }).click();
  await page.locator('#object-type').selectOption('display');
  await expect(page.locator('#object-type')).toHaveValue('display');

  const before = await page.locator('.twin-plan [data-object]').count();
  await page.getByRole('button', { name: 'Suggérer des emplacements', exact: true }).click();
  await expect(page.locator('.twin-plan [data-suggestion]').first()).toBeVisible();
  await page.getByRole('button', { name: 'Placer la suggestion 1', exact: true }).click();
  await expect(page.locator('.twin-plan [data-object]')).toHaveCount(before + 1);
  await expect(page.locator('#object-type')).toHaveValue('stand');

  // Detections are one grouped row; "Revoir" opens the first, "Tout confirmer" clears them in one undoable edit.
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  await expect(checklist.locator('[data-issue="unconfirmed"]')).toHaveCount(1);
  await expect(checklist.locator('[data-issue="unconfirmed"]')).toContainText(/\d+ éléments détectés à confirmer/);
  await checklist.getByRole('button', { name: /^Revoir le premier/ }).click();
  await expect(page.locator('#object-confirm')).toBeFocused();
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  await checklist.getByRole('button', { name: 'Tout confirmer', exact: true }).click();
  await expect(checklist.locator('[data-issue="unconfirmed"]')).toHaveCount(0);
  await checklist.getByRole('button', { name: 'Fermer', exact: true }).click();
  await page.getByRole('button', { name: 'Annuler', exact: true }).first().click();
  await page.getByRole('button', { name: 'Publier', exact: true }).click();
  await expect(checklist.locator('[data-issue="unconfirmed"]')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('Plan analysis runs the installed model in the browser and falls back without it', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  expect((await page.request.post('/api/auth/login', { data: { email: 'owner@browser.test', password } })).ok()).toBeTruthy();
  const current = await (await page.request.get('/api/stores/mine/layout')).json();
  expect((await page.request.put('/api/stores/mine/layout', { data: { revision: current.revision, layout: { ...current.draft, width: 32, depth: 22, objects: [], blueprint: undefined } } })).ok()).toBeTruthy();
  await page.route('**/vendor/plan-detector-v2/plan-detector.onnx', route => route.fulfill({ path: 'public/vendor/plan-detector-test/plan-detector.onnx', contentType: 'application/octet-stream' }));
  await page.goto('/app/espaces/atelier');
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 640; c.height = 440; const g = c.getContext('2d')!; g.fillStyle = 'white'; g.fillRect(0, 0, 640, 440); return c.toDataURL('image/png'); });
  await page.locator('#twin-upload').setInputFiles({ name: 'vide.png', mimeType: 'image/png', buffer: Buffer.from(png.split(',')[1], 'base64') });
  await page.locator('.studio-import-card').filter({ hasText: 'vide.png' }).getByRole('button', { name: 'Placer sur le plan', exact: true }).click();
  await page.getByRole('button', { name: 'Analyser le plan', exact: true }).click();
  await expect(page.locator('.twin-plan [data-object^="scan:"]')).toHaveCount(2, { timeout: 60_000 });
  await expect(page.getByRole('status').filter({ hasText: 'Rayonnage : 1' }).first()).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Modèle indisponible' })).toHaveCount(0);

  await page.unroute('**/vendor/plan-detector-v2/plan-detector.onnx');
  await page.route('**/vendor/plan-detector-v2/plan-detector.onnx', route => route.fulfill({ status: 404, body: '' }));
  await page.reload();
  // Fresh page: the model is loaded again (and now missing). Place the plan again rather than rely on draft recovery.
  await page.locator('#twin-upload').setInputFiles({ name: 'vide.png', mimeType: 'image/png', buffer: Buffer.from(png.split(',')[1], 'base64') });
  await page.locator('.studio-import-card').filter({ hasText: 'vide.png' }).first().getByRole('button', { name: 'Placer sur le plan', exact: true }).click();
  await page.getByRole('button', { name: 'Analyser le plan', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Modèle indisponible' }).first()).toBeVisible();
  expect(errors).toEqual([]);
});
