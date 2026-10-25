import { test, expect, type Page } from '@playwright/test';
import mongoose, { Types } from 'mongoose';
import { hashPassword } from '../../src/lib/auth/password';
import { emptyLayout, makeObject } from '../../src/lib/layouts/schema';
const password = 'offline-browser-password';
const storeId = new Types.ObjectId(), ownerId = new Types.ObjectId(), companyId = new Types.ObjectId(), spaceId = new Types.ObjectId();
const layout = { ...emptyLayout(), calibrated: true, objects: [{ ...makeObject('stand', 'stand', 'Stand téléchargé'), linkedSpaceId: String(spaceId) }] };
test.beforeAll(async () => {
  await mongoose.connect('mongodb://127.0.0.1:27017/thirdeye_browser_test');
  const db = mongoose.connection.db!;
  await db.collection('users').deleteMany({ email: { $in: ['offline-owner@browser.test', 'offline-company@browser.test'] } });
  const passwordHash = await hashPassword(password);
  await db.collection('users').insertMany([{ _id: ownerId, email: 'offline-owner@browser.test', role: 'HYPERMARKET' }, { _id: companyId, email: 'offline-company@browser.test', role: 'COMPANY' }].map(u => ({ ...u, passwordHash, name: 'Offline fixture', isActive: true, mustChangePassword: false, failedLogins: 0, skills: [] })));
  await db.collection('stores').insertOne({ _id: storeId, ownerId, name: 'Offline store', chain: 'Test', type: 'HYPERMARKET', isActive: true, address: { street: 'Test', city: 'Tunis', postalCode: '1000', country: 'TN' }, location: { type: 'Point', coordinates: [10, 36] }, openingHours: '08:00', contactEmail: 'offline-owner@browser.test', contactPhone: '1234', photos: [] });
  await db.collection('storelayouts').insertOne({ storeId, revision: 1, draft: layout, published: layout });
  await db.collection('promotionspaces').insertOne({ _id: spaceId, storeId, zoneId: new Types.ObjectId(), name: 'Stand téléchargé', surfaceArea: 6, agentCapacity: 2, status: 'ACTIVE', allowedActivities: ['ANIMATION'], equipmentProvided: ['Wi-Fi'], photos: [] });
});
test.afterAll(async () => {
  const db = mongoose.connection.db!;
  await Promise.all(['storelayouts', 'promotionspaces'].map(name => db.collection(name).deleteMany({ storeId })));
  await db.collection('stores').deleteOne({ _id: storeId });
  await db.collection('users').deleteMany({ _id: { $in: [ownerId, companyId] } });
  await db.collection('sessions').deleteMany({ userId: { $in: [ownerId, companyId] } });
  await mongoose.disconnect();
});
async function login(page: Page, email: string, path: string) {
  expect((await page.request.post('/api/auth/login', { data: { email, password } })).ok()).toBeTruthy();
  await page.goto(path);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}
async function noOverflow(page: Page) {
  const overflow = await page.evaluate(() => [...document.querySelectorAll('main *')].filter(el => el.getBoundingClientRect().right > window.innerWidth + 1).map(el => ({ tag: el.tagName, text: el.textContent?.slice(0, 70), width: Math.round(el.getBoundingClientRect().width) })));
  expect(overflow).toEqual([]);
}
test('download survives a cold offline reload on mobile and logout clears it', async ({ page, context }) => {
  await login(page, 'offline-company@browser.test', '/app/explorer');
  await page.getByLabel('Magasin', { exact: true }).selectOption(String(storeId));
  await page.getByRole('button', { name: 'Disponible hors ligne', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Plan téléchargé.' })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Plans sur cet appareil' })).toBeVisible();
  await page.getByRole('button', { name: 'Offline store · Plan publié', exact: true }).click();
  await page.getByRole('button', { name: 'Stand téléchargé', exact: true }).click();
  await expect(page.getByText('Capacité : 2 promoteurs', { exact: true })).toBeVisible();
  await expect(page.getByText('Wi-Fi', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Demander une réservation' })).toHaveCount(0);
  await noOverflow(page);
  await page.screenshot({ path: 'test-results/offline-plan-mobile.png', fullPage: true });
  await context.setOffline(false);
  await page.getByRole('link', { name: 'Retourner dans l’application' }).click();
  await page.getByRole('button', { name: 'Se déconnecter' }).last().click();
  await expect(page).toHaveURL(/connexion/);
  await page.goto('/offline/plans');
  await expect(page.getByText(/Aucun plan téléchargé/)).toBeVisible();
});
test('offline owner edits survive reload, sync explicitly and preserve conflicts', async ({ page, context }) => {
  await login(page, 'offline-owner@browser.test', '/app/espaces/atelier');
  await expect(page.getByRole('status').filter({ hasText: 'Modifications enregistrées sur cet appareil.' })).toBeVisible();
  await context.setOffline(true); await page.reload();
  await page.getByRole('button', { name: /Atelier du jumeau numérique · Brouillon privé/ }).click();
  await expect(page.getByRole('button', { name: 'Publier', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Propriétés et calques', exact: true }).click();
  await page.getByRole('button', { name: 'Stand téléchargé', exact: true }).click();
  await page.getByLabel('Nom', { exact: true }).fill('Brouillon hors ligne');
  await expect(page.getByRole('status').filter({ hasText: 'Modifications enregistrées sur cet appareil.' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /Atelier du jumeau numérique · Brouillon privé/ }).click();
  await page.getByRole('button', { name: 'Propriétés et calques', exact: true }).click();
  await page.getByRole('button', { name: 'Brouillon hors ligne', exact: true }).click();
  await expect(page.getByLabel('Nom', { exact: true })).toHaveValue('Brouillon hors ligne');
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Synchroniser', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Enregistré$/ })).toBeVisible();
  await expect.poll(async () => (await mongoose.connection.db!.collection('storelayouts').findOne({ storeId }))!.draft.objects[0].name).toBe('Brouillon hors ligne');
  await page.getByLabel('Nom', { exact: true }).fill('Version locale conservée');
  await expect(page.getByRole('status').filter({ hasText: 'Modifications enregistrées sur cet appareil.' })).toBeVisible();
  await mongoose.connection.db!.collection('storelayouts').updateOne({ storeId }, { $inc: { revision: 1 } });
  await page.getByRole('button', { name: 'Synchroniser', exact: true }).click();
  await expect(page.getByText(/Le serveur contient une autre révision/).first()).toBeVisible();
  await expect(page.getByLabel('Nom', { exact: true })).toHaveValue('Version locale conservée');
  expect((await mongoose.connection.db!.collection('storelayouts').findOne({ storeId }))!.draft.objects[0].name).toBe('Brouillon hors ligne');
  await noOverflow(page);
  await page.screenshot({ path: 'test-results/offline-draft-conflict-mobile.png', fullPage: true });
});
