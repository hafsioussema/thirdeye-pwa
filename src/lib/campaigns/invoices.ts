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
import { computeTunisianTaxes, INVOICE_DUE_DAYS, type InvoiceStatus, invoiceStatusOf, normalizeTnd, sumTnd } from './types';

function toInvoice(i: CampaignInvoiceDoc, now = dayString(today())): InvoiceView {
  const paid = sumTnd(i.payments.map((p) => p.amount));
  const dueOn = dayString(i.dueOn);
  return {
    id: String(i._id),
    campaignId: String(i.campaignId),
    contractId: String(i.contractId),
    number: i.number,
    amount: i.amount,
    paid,
    remaining: Math.max(0, sumTnd([i.amount, -paid])),
    status: invoiceStatusOf(i.amount, paid, dueOn, now),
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
        status: p.status ?? 'declared',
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
  await backfillInvoices(company);
  const rows = await CampaignInvoice.find({ $and: [scopeFor(company), ...(campaignId ? [{ campaignId: new Types.ObjectId(campaignId) }] : [])] })
    .sort({ dueOn: 1, _id: 1 })
    .limit(500)
    .lean();
  return rows.map((r) => toInvoice(r)).filter((i) => keep[filter](i.status));
}

/** Totals for the payments page and the dashboard. */
export function financeSummary(invoices: InvoiceView[], now = dayString(today())) {
  const month = now.slice(0, 7);
  const open = invoices.filter((i) => i.status !== 'paid');
  const overdue = open.filter((i) => i.status === 'overdue');
  return {
    toPay: sumTnd(open.map((i) => i.remaining)),
    openCount: open.length,
    overdue: sumTnd(overdue.map((i) => i.remaining)),
    overdueCount: overdue.length,
    paidThisMonth: sumTnd(invoices.flatMap((i) => i.payments.filter((p) => p.paidOn.startsWith(month)).map((p) => p.amount))),
  };
}

/** BF-25: every payment of the brand, newest first, with what it paid. */
export function paymentHistory(invoices: InvoiceView[]): PaymentHistoryEntry[] {
  return invoices
    .flatMap((i) => i.payments.map((p) => ({ ...p, invoiceId: i.id, campaignId: i.campaignId, number: i.number, campaignName: i.terms.campaignName, standName: i.terms.standName })))
    .sort((a, b) => b.paidOn.localeCompare(a.paidOn) || b.id.localeCompare(a.id));
}

async function findOwnInvoice(company: Principal, id: string, invoiceId: string) {
  const campaign = await findOwn(company, id);
  const row = await CampaignInvoice.findOne({ $and: [{ _id: invoiceId, campaignId: campaign._id }, scopeFor(company)] }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  return row;
}

/**
 * BF-24: records a payment. Not in the future, and never more than what is left to pay (400): an overpayment is a
 * typing mistake far more often than a real one. Several payments can settle one invoice.
 */
export async function recordPayment(company: Principal, id: string, invoiceId: string, b: RecordPaymentBody): Promise<InvoiceView> {
  const invoice = await findOwnInvoice(company, id, invoiceId);
  const paidOn = toDay(b.paidOn);
  if (paidOn > today()) throw new HttpError(400, 'paidOn: must be today or earlier');
  const remaining = sumTnd([invoice.amount, -sumTnd(invoice.payments.map((p) => p.amount))]);
  if (b.amount > remaining) throw new HttpError(400, `amount: more than what is left to pay (${remaining} TND)`, 'PAYMENT_TOO_HIGH');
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
  if (!row) throw new HttpError(409, 'The invoice changed meanwhile, reload and try again', 'INVOICE_CHANGED');
  audit('campaign.payment_recorded', { actorId: company.id, campaignId: id, invoiceId, paymentId: String(payment._id), amount: b.amount });
  return toInvoice(row);
}

/** Removes a payment recorded by mistake. */
export async function deletePayment(company: Principal, id: string, invoiceId: string, paymentId: string): Promise<InvoiceView> {
  const invoice = await findOwnInvoice(company, id, invoiceId);
  const row = await CampaignInvoice.findOneAndUpdate(
    { _id: invoice._id, 'payments._id': new Types.ObjectId(paymentId) },
    { $pull: { payments: { _id: new Types.ObjectId(paymentId) } } },
    { returnDocument: 'after' },
  ).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  audit('campaign.payment_deleted', { actorId: company.id, campaignId: id, invoiceId, paymentId });
  return toInvoice(row);
}

/**
 * BF-24: The hypermarket confirms receipt of a declared payment.
 * Transitions payment to 'confirmed'. If total confirmed equals invoice amount, invoice becomes 'paid'.
 */
export async function confirmPaymentReceipt(
  actor: Principal,
  campaignId: string,
  invoiceId: string,
  paymentId: string,
): Promise<InvoiceView> {
  const invoice = await CampaignInvoice.findOne({ _id: invoiceId, campaignId: new Types.ObjectId(campaignId) }).lean();
  if (!invoice) throw new HttpError(404, 'Invoice not found');

  if (actor.role !== Role.ADMIN) {
    if (actor.role !== Role.HYPERMARKET) {
      throw new HttpError(403, 'Forbidden');
    }
    if (invoice.terms.hypermarketId && invoice.terms.hypermarketId !== actor.id) {
      throw new HttpError(403, 'This invoice is for another hypermarket');
    }
  }

  const row = await CampaignInvoice.findOneAndUpdate(
    { _id: invoice._id, 'payments._id': new Types.ObjectId(paymentId) },
    {
      $set: {
        'payments.$.status': 'confirmed',
        'payments.$.confirmedAt': new Date(),
        'payments.$.confirmedBy': new Types.ObjectId(actor.id),
        'payments.$.disputedAt': null,
        'payments.$.disputeReason': null,
      },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!row) throw new HttpError(404, 'Payment not found on this invoice');

  audit('campaign.payment_confirmed', { actorId: actor.id, campaignId, invoiceId, paymentId });
  return toInvoice(row);
}

/**
 * BF-24: The hypermarket disputes a declared payment (e.g. transfer never arrived or incorrect reference).
 * Transitions payment to 'disputed'. Invoice status transitions to 'disputed'.
 */
export async function disputePaymentReceipt(
  actor: Principal,
  campaignId: string,
  invoiceId: string,
  paymentId: string,
  reason: string,
): Promise<InvoiceView> {
  const invoice = await CampaignInvoice.findOne({ _id: invoiceId, campaignId: new Types.ObjectId(campaignId) }).lean();
  if (!invoice) throw new HttpError(404, 'Invoice not found');

  if (actor.role !== Role.ADMIN) {
    if (actor.role !== Role.HYPERMARKET) {
      throw new HttpError(403, 'Forbidden');
    }
    if (invoice.terms.hypermarketId && invoice.terms.hypermarketId !== actor.id) {
      throw new HttpError(403, 'This invoice is for another hypermarket');
    }
  }

  const row = await CampaignInvoice.findOneAndUpdate(
    { _id: invoice._id, 'payments._id': new Types.ObjectId(paymentId) },
    {
      $set: {
        'payments.$.status': 'disputed',
        'payments.$.disputedAt': new Date(),
        'payments.$.disputeReason': reason.trim(),
        'payments.$.confirmedAt': null,
        'payments.$.confirmedBy': null,
      },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!row) throw new HttpError(404, 'Payment not found on this invoice');

  audit('campaign.payment_disputed', { actorId: actor.id, campaignId, invoiceId, paymentId, reason: reason.trim() });
  return toInvoice(row);
}
