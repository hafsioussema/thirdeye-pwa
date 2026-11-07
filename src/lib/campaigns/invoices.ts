import { Types } from 'mongoose';
import { CampaignContract, type CampaignContractDoc } from '@/models/CampaignContract';
import { CampaignInvoice, type CampaignInvoiceDoc } from '@/models/CampaignInvoice';
import { audit } from '../auth/audit';
import { Role } from '../auth/roles';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { addDays, dayString, toDay, today } from '../teams/days';
import type { InvoiceView, PaymentHistoryEntry, RecordPaymentBody } from './schemas';
import { findOwn, scopeFor } from './service';
import { CATCH_UP, throttled } from './throttle';
import { computeTunisianTaxes, INVOICE_DUE_DAYS, type InvoiceStatus, type PaymentStatus, invoiceStatusOf, normalizeTnd, paymentStatusOf, paymentTotals, sumTnd } from './types';

/** What the brand may still declare: the amount less every payment that is not disputed. */
export const leftToDeclare = (i: Pick<CampaignInvoiceDoc, 'amount' | 'payments'>) => {
  const { confirmed, declared } = paymentTotals(i.payments);
  return Math.max(0, sumTnd([i.amount, -confirmed, -declared]));
};

export function toInvoice(i: CampaignInvoiceDoc, now = dayString(today())): InvoiceView {
  const { confirmed, declared } = paymentTotals(i.payments);
  const dueOn = dayString(i.dueOn);
  return {
    id: String(i._id),
    campaignId: String(i.campaignId),
    contractId: String(i.contractId),
    number: i.number,
    amount: i.amount,
    // Paid as the brand sees it: confirmed plus declared. A disputed payment is not paid.
    paid: sumTnd([confirmed, declared]),
    confirmed,
    awaiting: declared,
    remaining: leftToDeclare(i),
    status: invoiceStatusOf(i.amount, i.payments, dueOn, now),
    issuedOn: dayString(i.issuedOn),
    dueOn,
    terms: { ...i.terms, from: dayString(i.terms.from), to: dayString(i.terms.to) },
    payments: [...i.payments]
      .sort((a, b) => b.paidOn.getTime() - a.paidOn.getTime())
      .map((p) => ({
        id: String(p._id),
        amount: p.amount,
        paidOn: dayString(p.paidOn),
        method: p.method,
        reference: p.reference ?? null,
        status: paymentStatusOf(p),
        confirmedAt: p.confirmedAt ? p.confirmedAt.toISOString() : null,
        disputedAt: p.disputedAt ? p.disputedAt.toISOString() : null,
        disputeReason: p.disputeReason ?? null,
      })),
  };
}

/**
 * BF-22: the invoice of a contract both parties signed, issued today and due INVOICE_DUE_DAYS later. Numbered
 * FAC-YYYY-NNNN per brand; a clash on the number (two at once) is retried. Idempotent: one invoice per contract.
 */
export async function issueInvoice(contract: CampaignContractDoc): Promise<void> {
  if (!contract.brandSignedAt || !contract.hypermarketSignedAt || !contract.terms) return;
  if (await CampaignInvoice.exists({ contractId: contract._id })) return;
  const issuedOn = today();
  const year = issuedOn.getUTCFullYear();
  for (let attempt = 0; attempt < 3; attempt++) {
    const count = await CampaignInvoice.countDocuments({ companyId: contract.companyId, number: { $regex: `^FAC-${year}-` } });
    const number = `FAC-${year}-${String(count + 1 + attempt).padStart(4, '0')}`;
    try {
      await CampaignInvoice.create({
        campaignId: contract.campaignId,
        companyId: contract.companyId,
        contractId: contract._id,
        number,
        amount: computeTunisianTaxes(contract.terms.price).ttc,
        issuedOn,
        dueOn: addDays(issuedOn, INVOICE_DUE_DAYS),
        terms: {
          campaignName: contract.terms.campaignName,
          client: contract.terms.client,
          standName: contract.stand.name,
          storeName: contract.stand.storeName,
          city: contract.stand.city,
          hypermarketId: contract.stand.hypermarketId,
          from: contract.from,
          to: contract.to,
        },
      });
      audit('campaign.invoice_issued', { campaignId: String(contract.campaignId), contractId: String(contract._id), number });
      return;
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
      if (await CampaignInvoice.exists({ contractId: contract._id })) return; // issued meanwhile
    }
  }
}

/** Contracts signed before invoices existed (or whose signature step was interrupted) get theirs. */
async function backfillInvoices(company: Principal): Promise<void> {
  const signed = await CampaignContract.find({ $and: [scopeFor(company), { brandSignedAt: { $ne: null } }, { hypermarketSignedAt: { $ne: null } }] }).lean();
  if (!signed.length) return;
  const invoiced = new Set((await CampaignInvoice.find({ contractId: { $in: signed.map((c) => c._id) } }, { contractId: 1 }).lean()).map((i) => String(i.contractId)));
  for (const c of signed) if (!invoiced.has(String(c._id))) await issueInvoice(c);
}

export type InvoiceFilter = 'open' | 'overdue' | 'paid' | 'all';
const keep: Record<InvoiceFilter, (s: InvoiceStatus) => boolean> = {
  open: (s) => s !== 'paid',
  overdue: (s) => s === 'overdue',
  paid: (s) => s === 'paid',
  all: () => true,
};

/** BF-23 and BF-26: the brand's invoices with their derived status, soonest due first. */
export async function listInvoices(company: Principal, filter: InvoiceFilter = 'all', campaignId?: string): Promise<InvoiceView[]> {
  await throttled(`invoices:${company.id}`, CATCH_UP.invoices, () => backfillInvoices(company));
  const rows = await CampaignInvoice.find({ $and: [scopeFor(company), ...(campaignId ? [{ campaignId: new Types.ObjectId(campaignId) }] : [])] })
    .sort({ dueOn: 1, _id: 1 })
    .limit(500)
    .lean();
  return rows.map((r) => toInvoice(r)).filter((i) => keep[filter](i.status));
}

/** How many invoices the campaign has, for its tab. */
export function countInvoices(company: Principal, campaignId: string): Promise<number> {
  return CampaignInvoice.countDocuments({ $and: [scopeFor(company), { campaignId: new Types.ObjectId(campaignId) }] });
}

/**
 * The hypermarket's side: invoices of the contracts of its stores, soonest due first. Matched on the invoice's
 * `terms.hypermarketId`, or through its contract for invoices issued before that field existed.
 */
async function hypermarketInvoiceFilter(hypermarketId: string) {
  const contracts = await CampaignContract.find({ 'stand.hypermarketId': hypermarketId }, { _id: 1 }).lean();
  return { $or: [{ 'terms.hypermarketId': hypermarketId }, { contractId: { $in: contracts.map((c) => c._id) } }] };
}

export async function listInvoicesForHypermarket(hypermarket: Principal): Promise<InvoiceView[]> {
  const rows = await CampaignInvoice.find(await hypermarketInvoiceFilter(hypermarket.id)).sort({ dueOn: 1, _id: 1 }).limit(500).lean();
  return rows.map((r) => toInvoice(r));
}

/** Is this invoice one of the hypermarket's stores? Checked on the invoice, else on its contract (older invoices). */
async function isHypermarketOf(invoice: Pick<CampaignInvoiceDoc, 'contractId' | 'terms'>, hypermarketId: string): Promise<boolean> {
  if (invoice.terms.hypermarketId) return invoice.terms.hypermarketId === hypermarketId;
  return Boolean(await CampaignContract.exists({ _id: invoice.contractId, 'stand.hypermarketId': hypermarketId }));
}

const notDisputed = (p: { status: string }) => p.status !== 'disputed';

/** Totals for the brand's payments page and the dashboard. A disputed payment is not counted as paid. */
export function financeSummary(invoices: InvoiceView[], now = dayString(today())) {
  const month = now.slice(0, 7);
  const open = invoices.filter((i) => i.status !== 'paid');
  const overdue = open.filter((i) => i.status === 'overdue');
  return {
    toPay: sumTnd(open.map((i) => i.remaining)),
    openCount: open.length,
    overdue: sumTnd(overdue.map((i) => i.remaining)),
    overdueCount: overdue.length,
    paidThisMonth: sumTnd(invoices.flatMap((i) => i.payments.filter((p) => notDisputed(p) && p.paidOn.startsWith(month)).map((p) => p.amount))),
  };
}

/** Totals for the hypermarket's payments page: what waits for its confirmation, what is late, what it received. */
export function hypermarketSummary(invoices: InvoiceView[], now = dayString(today())) {
  const month = now.slice(0, 7);
  const toConfirm = invoices.flatMap((i) => i.payments.filter((p) => p.status === 'declared'));
  const overdue = invoices.filter((i) => i.status === 'overdue');
  return {
    toConfirm: sumTnd(toConfirm.map((p) => p.amount)),
    toConfirmCount: toConfirm.length,
    overdue: sumTnd(overdue.map((i) => i.remaining)),
    overdueCount: overdue.length,
    receivedThisMonth: sumTnd(invoices.flatMap((i) => i.payments.filter((p) => p.status === 'confirmed' && p.paidOn.startsWith(month)).map((p) => p.amount))),
  };
}

/** BF-25: every payment of the brand, newest first, with what it paid. */
export function paymentHistory(invoices: InvoiceView[]): PaymentHistoryEntry[] {
  return invoices
    .flatMap((i) => i.payments.map((p) => ({ ...p, invoiceId: i.id, campaignId: i.campaignId, number: i.number, campaignName: i.terms.campaignName, standName: i.terms.standName })))
    .sort((a, b) => b.paidOn.localeCompare(a.paidOn) || b.id.localeCompare(a.id));
}

export async function findOwnInvoice(company: Principal, id: string, invoiceId: string) {
  const campaign = await findOwn(company, id);
  const row = await CampaignInvoice.findOne({ $and: [{ _id: invoiceId, campaignId: campaign._id }, scopeFor(company)] }).lean();
  if (!row) throw new HttpError(404, 'Introuvable');
  return row;
}

/**
 * BF-24: records a payment. Not in the future, and never more than what is left to pay (400): an overpayment is a
 * typing mistake far more often than a real one. Several payments can settle one invoice.
 */
export async function recordPayment(company: Principal, id: string, invoiceId: string, b: RecordPaymentBody): Promise<InvoiceView> {
  const invoice = await findOwnInvoice(company, id, invoiceId);
  const paidOn = toDay(b.paidOn);
  if (paidOn > today()) throw new HttpError(400, "paidOn : doit être aujourd'hui ou avant");
  const remaining = leftToDeclare(invoice); // a disputed payment doesn't count: the brand pays again
  if (b.amount > remaining) throw new HttpError(400, `amount : plus que le reste à payer (${remaining} TND)`, 'PAYMENT_TOO_HIGH');
  const payment = {
    _id: new Types.ObjectId(),
    amount: normalizeTnd(b.amount),
    paidOn,
    method: b.method,
    reference: b.reference ?? null,
    status: 'declared' as const,
    confirmedAt: null,
    confirmedBy: null,
    disputedAt: null,
    disputeReason: null,
    recordedBy: new Types.ObjectId(company.id),
  };
  // Only if nothing was paid meanwhile, so two payments at once can't overpay.
  const row = await CampaignInvoice.findOneAndUpdate(
    { _id: invoice._id, payments: { $size: invoice.payments.length } },
    { $push: { payments: payment } },
    { returnDocument: 'after' },
  ).lean();
  if (!row) throw new HttpError(409, 'La facture a changé entre-temps, rechargez et réessayez', 'INVOICE_CHANGED');
  audit('campaign.payment_recorded', { actorId: company.id, campaignId: id, invoiceId, paymentId: String(payment._id), amount: b.amount });
  return toInvoice(row);
}

/**
 * Removes a payment recorded by mistake, or a disputed one before declaring it again. A payment the hypermarket
 * confirmed is settled: it can't be removed (409 `PAYMENT_CONFIRMED`).
 */
export async function deletePayment(company: Principal, id: string, invoiceId: string, paymentId: string): Promise<InvoiceView> {
  const invoice = await findOwnInvoice(company, id, invoiceId);
  const payment = invoice.payments.find((p) => String(p._id) === paymentId);
  if (!payment) throw new HttpError(404, 'Introuvable');
  if (paymentStatusOf(payment) === 'confirmed') throw new HttpError(409, 'Un paiement confirmé ne peut plus être supprimé', 'PAYMENT_CONFIRMED');
  const row = await CampaignInvoice.findOneAndUpdate(
    { _id: invoice._id, payments: { $elemMatch: { _id: payment._id, status: { $in: ['declared', 'disputed'] } } } },
    { $pull: { payments: { _id: payment._id } } },
    { returnDocument: 'after' },
  ).lean();
  if (!row) throw new HttpError(409, 'La facture a changé entre-temps, rechargez et réessayez', 'INVOICE_CHANGED');
  audit('campaign.payment_deleted', { actorId: company.id, campaignId: id, invoiceId, paymentId });
  return toInvoice(row);
}

/**
 * The invoice a hypermarket (or an admin) answers a payment on: 404 when it doesn't exist, 403 when it is another
 * hypermarket's. The owner check is strict: an invoice whose store can't be traced to the caller is refused.
 */
async function invoiceForAnswer(actor: Principal, campaignId: string, invoiceId: string) {
  const invoice = await CampaignInvoice.findOne({ _id: invoiceId, campaignId: new Types.ObjectId(campaignId) }).lean();
  if (!invoice) throw new HttpError(404, 'Facture introuvable');
  if (actor.role === Role.ADMIN) return invoice;
  if (actor.role !== Role.HYPERMARKET) throw new HttpError(403, 'Accès refusé');
  if (!(await isHypermarketOf(invoice, actor.id))) throw new HttpError(403, 'Cette facture concerne un autre hypermarché');
  return invoice;
}

/**
 * Moves one payment to `status` when it is in one of `from`. 404 when the payment isn't on the invoice, 409
 * `PAYMENT_NOT_PENDING` when it is in another state (already confirmed, or the brand removed it meanwhile).
 */
async function answerPayment(invoice: CampaignInvoiceDoc, paymentId: string, from: PaymentStatus[], set: Record<string, unknown>) {
  if (!Types.ObjectId.isValid(paymentId) || !invoice.payments.some((p) => String(p._id) === paymentId)) throw new HttpError(404, 'Paiement introuvable sur cette facture');
  const row = await CampaignInvoice.findOneAndUpdate(
    { _id: invoice._id, payments: { $elemMatch: { _id: new Types.ObjectId(paymentId), status: { $in: from } } } },
    { $set: Object.fromEntries(Object.entries(set).map(([k, v]) => [`payments.$.${k}`, v])) },
    { returnDocument: 'after' },
  ).lean();
  if (!row) throw new HttpError(409, "Ce paiement n'attend plus de réponse", 'PAYMENT_NOT_PENDING');
  return row;
}

/**
 * BF-24: the hypermarket confirms it received a declared payment (or, after checking again, a payment it disputed).
 * Once the confirmed payments cover the amount, the invoice is paid.
 */
export async function confirmPaymentReceipt(actor: Principal, campaignId: string, invoiceId: string, paymentId: string): Promise<InvoiceView> {
  const invoice = await invoiceForAnswer(actor, campaignId, invoiceId);
  const row = await answerPayment(invoice, paymentId, ['declared', 'disputed'], {
    status: 'confirmed',
    confirmedAt: new Date(),
    confirmedBy: new Types.ObjectId(actor.id),
    disputedAt: null,
    disputeReason: null,
  });
  audit('campaign.payment_confirmed', { actorId: actor.id, campaignId, invoiceId, paymentId });
  return toInvoice(row);
}

/**
 * BF-24: the hypermarket disputes a declared payment (transfer never arrived, wrong reference...). The payment no longer
 * counts: the brand sees the reason, removes it and declares the right one.
 */
export async function disputePaymentReceipt(actor: Principal, campaignId: string, invoiceId: string, paymentId: string, reason: string): Promise<InvoiceView> {
  const invoice = await invoiceForAnswer(actor, campaignId, invoiceId);
  const row = await answerPayment(invoice, paymentId, ['declared'], {
    status: 'disputed',
    disputedAt: new Date(),
    disputeReason: reason.trim(),
    confirmedAt: null,
    confirmedBy: null,
  });
  audit('campaign.payment_disputed', { actorId: actor.id, campaignId, invoiceId, paymentId });
  return toInvoice(row);
}
