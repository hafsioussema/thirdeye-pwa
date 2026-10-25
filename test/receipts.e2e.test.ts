import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as archiveRoute } from '@/app/api/campaigns/[id]/archive/route';
import { DELETE as deleteExpenseRoute } from '@/app/api/campaigns/[id]/expenses/[expenseId]/route';
import { DELETE as removeRoute, GET as downloadRoute, PUT as attachRoute } from '@/app/api/campaigns/[id]/expenses/[expenseId]/receipt/route';
import { POST as addExpenseRoute } from '@/app/api/campaigns/[id]/expenses/route';
import { POST as createCampaignRoute } from '@/app/api/campaigns/route';
import { Role } from '@/lib/auth/roles';
import { connectDb } from '@/lib/db';
import { addDays, dayString, today } from '@/lib/teams/days';
import { Campaign } from '@/models/Campaign';
import { CampaignExpense } from '@/models/CampaignExpense';
import { RateLimit } from '@/models/RateLimit';
import { Session } from '@/models/Session';
import { User } from '@/models/User';
import { Client, makeUser, PASSWORD } from './helpers';

const day = (offset: number) => dayString(addDays(today(), offset));
const PDF = new Uint8Array([...'%PDF-1.7\n%test\n'].map((c) => c.charCodeAt(0)));
const receiptFiles = () => mongoose.connection.db!.collection('campaignReceipts.files');

async function loginAs(email: string) {
  const c = new Client();
  expect((await c.call(login, 'POST', '/api/auth/login', { body: { email, password: PASSWORD } })).status).toBe(200);
  return c;
}

const form = (bytes: Uint8Array<ArrayBuffer>, name = 'facture.pdf', type = 'application/pdf') => {
  const f = new FormData();
  f.append('file', new File([bytes], name, { type }));
  return f;
};

const path = (id: string, expenseId: string) => `/api/campaigns/${id}/expenses/${expenseId}/receipt`;
const attach = (c: Client, id: string, expenseId: string, f: FormData) => c.call(attachRoute, 'PUT', path(id, expenseId), { params: { id, expenseId }, form: f });
const download = (c: Client, id: string, expenseId: string) => c.call(downloadRoute, 'GET', path(id, expenseId), { params: { id, expenseId } });
const remove = (c: Client, id: string, expenseId: string) => c.call(removeRoute, 'DELETE', path(id, expenseId), { params: { id, expenseId } });

/** A logged-in brand with one campaign holding one expense. */
async function brandWithExpense(email = 'company@test.dev') {
  const u = await makeUser(Role.COMPANY, { email, hired: true });
  const c = await loginAs(u.email);
  const camp = await c.call(createCampaignRoute, 'POST', '/api/campaigns', {
    body: { name: 'Rentrée', client: 'Client', type: 'degustation', budget: 1000, startsAt: day(0), endsAt: day(10) },
  });
  expect(camp.status).toBe(201);
  const id = camp.body.id as string;
  const b = await c.call(addExpenseRoute, 'POST', `/api/campaigns/${id}/expenses`, {
    params: { id },
    body: { category: 'materiel', label: 'Kakémonos', amount: 120, spentOn: day(0) },
  });
  expect(b.status).toBe(201);
  return { c, id, expenseId: b.body.expenses[0].id as string };
}

beforeAll(async () => {
  await connectDb();
  await Promise.all([User.init(), Session.init(), Campaign.init(), CampaignExpense.init()]);
});
afterAll(() => mongoose.disconnect());
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Session.deleteMany({}), RateLimit.deleteMany({}), Campaign.deleteMany({}), CampaignExpense.deleteMany({})]);
  await Promise.all([receiptFiles().deleteMany({}), mongoose.connection.db!.collection('campaignReceipts.chunks').deleteMany({})]);
});

describe('receipts: access', () => {
  it('other roles and unhired staff are refused', async () => {
    const { id, expenseId } = await brandWithExpense();
    const users = [
      ...[Role.ADMIN, Role.HYPERMARKET, Role.HR_MANAGER, Role.PROJECT_MANAGER, Role.SALES_PROMOTER].map((r) => makeUser(r, { hired: true })),
      makeUser(Role.PROJECT_MANAGER, { email: 'pm-applicant@test.dev' }),
      makeUser(Role.SALES_PROMOTER, { email: 'sp-applicant@test.dev' }),
    ];
    for (const u of await Promise.all(users)) {
      const c = await loginAs(u.email);
      expect((await attach(c, id, expenseId, form(PDF))).status).toBe(403);
      expect((await download(c, id, expenseId)).status).toBe(403);
      expect((await remove(c, id, expenseId)).status).toBe(403);
    }
  });

  it("another brand can't see or touch the receipt", async () => {
    const { c, id, expenseId } = await brandWithExpense();
    expect((await attach(c, id, expenseId, form(PDF))).status).toBe(200);
    const { c: other } = await brandWithExpense('other@test.dev');
    expect((await download(other, id, expenseId)).status).toBe(404);
    expect((await attach(other, id, expenseId, form(PDF))).status).toBe(404);
    expect((await remove(other, id, expenseId)).status).toBe(404);
  });
});

describe('receipts: lifecycle', () => {
  it('attaches, downloads, replaces and removes a receipt', async () => {
    const { c, id, expenseId } = await brandWithExpense();
    const up = await attach(c, id, expenseId, form(PDF, 'C:\\fakepath\\facture.pdf'));
    expect(up.status).toBe(200);
    expect(up.body.expenses[0].receipt).toEqual({ name: 'facture.pdf', type: 'application/pdf', size: PDF.byteLength });

    const got = await download(c, id, expenseId);
    expect(got.status).toBe(200);
    expect(got.body).toContain('%PDF-1.7');

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    expect((await attach(c, id, expenseId, form(png, 'recu.png', 'image/png'))).body.expenses[0].receipt.type).toBe('image/png');
    expect(await receiptFiles().countDocuments()).toBe(1); // the replaced file is gone

    const del = await remove(c, id, expenseId);
    expect(del.status).toBe(200);
    expect(del.body.expenses[0].receipt).toBeNull();
    expect(await receiptFiles().countDocuments()).toBe(0);
    expect((await download(c, id, expenseId)).status).toBe(404);
  });

  it('types the file from its bytes, not its name', async () => {
    const { c, id, expenseId } = await brandWithExpense();
    const html = new Uint8Array([...'<html><script>alert(1)</script>'].map((ch) => ch.charCodeAt(0)));
    const r = await attach(c, id, expenseId, form(html, 'facture.pdf', 'application/pdf'));
    expect(r.status).toBe(415);
    expect(r.body.code).toBe('RECEIPT_TYPE');
  });

  it('refuses a file over 5 MB', async () => {
    const { c, id, expenseId } = await brandWithExpense();
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(PDF);
    expect((await attach(c, id, expenseId, form(big))).status).toBe(413);
  });

  it('deleting the expense deletes its receipt', async () => {
    const { c, id, expenseId } = await brandWithExpense();
    await attach(c, id, expenseId, form(PDF));
    const r = await c.call(deleteExpenseRoute, 'DELETE', `/api/campaigns/${id}/expenses/${expenseId}`, { params: { id, expenseId } });
    expect(r.status).toBe(200);
    expect(await receiptFiles().countDocuments()).toBe(0);
  });

  it('an archived campaign keeps its receipts readable but locked', async () => {
    const { c, id, expenseId } = await brandWithExpense();
    await attach(c, id, expenseId, form(PDF));
    expect((await c.call(archiveRoute, 'POST', `/api/campaigns/${id}/archive`, { params: { id } })).status).toBe(200);
    expect((await download(c, id, expenseId)).status).toBe(200);
    expect((await attach(c, id, expenseId, form(PDF))).status).toBe(409);
    expect((await remove(c, id, expenseId)).status).toBe(409);
  });
});
