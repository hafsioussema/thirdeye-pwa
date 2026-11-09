import { Types } from 'mongoose';
import { CampaignInvoice } from '@/models/CampaignInvoice';
import { PspCheckout, type CheckoutStatus, type PspCheckoutDoc } from '@/models/PspCheckout';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { today } from '../teams/days';
import { findOwnInvoice, leftToDeclare } from './invoices';
import { env } from '../env';
import { CHECKOUT_LIFESPAN_MIN, createKonnectPayment, getKonnectPayment, mockPayUrl, pspConfigured, pspProvider, type PspPayment } from './psp';
import { normalizeTnd } from './types';

/**
 * Mock mode: the "PSP" is the simulated page, whose answer is stored on the checkout. Never completed once mock mode
 * is off (production), so a simulated checkout can't be cashed in there.
 */
export const mockPayment = (c: Pick<PspCheckoutDoc, '_id' | 'paymentRef' | 'amount' | 'mockResult'>, mockOn = env().pspMock): PspPayment => ({
  ref: c.paymentRef,
  completed: mockOn && c.mockResult === 'completed',
  amount: c.amount,
  orderId: String(c._id),
});

/** An open checkout is reused (same link) while it asks for the same amount and has at least this long left. */
const REUSE_MARGIN_MS = 2 * 60_000;

export const isReusable = (c: Pick<PspCheckoutDoc, 'status' | 'amount' | 'expiresAt'>, amount: number, now = Date.now()) =>
  c.status === 'open' && c.amount === amount && c.expiresAt.getTime() - now > REUSE_MARGIN_MS;

/**
 * The brand pays what is left on an invoice online: returns Konnect's payment page. Starting twice gives the same
 * link while it is valid. 409 `INVOICE_SETTLED` when nothing is left, 503 `PSP_DISABLED` without Konnect keys.
 * `origin` is the app's public address, for the webhook and the way back.
 */
export async function startOnlinePayment(company: Principal, campaignId: string, invoiceId: string, origin: string) {
  if (!pspConfigured()) throw new HttpError(503, "Le paiement en ligne n'est pas configuré", 'PSP_DISABLED');
  let invoice = await findOwnInvoice(company, campaignId, invoiceId);

  // A payment made earlier whose webhook never came (closed tab, localhost) is recorded first: else the brand pays twice.
  const open = await PspCheckout.find({ invoiceId: invoice._id, status: 'open' }).sort({ createdAt: -1 }).limit(5).lean();
  let latest: (typeof open)[number] | null = null;
  for (const c of open) {
    const status = await settleCheckout(c);
    if (status === 'open' && !latest) latest = c;
    if (status === 'paid') invoice = await findOwnInvoice(company, campaignId, invoiceId);
  }

  const amount = leftToDeclare(invoice);
  if (amount <= 0) throw new HttpError(409, 'Il ne reste rien à payer sur cette facture', 'INVOICE_SETTLED');
  if (latest && isReusable(latest, amount)) return { payUrl: latest.payUrl, checkoutId: String(latest._id) };

  const id = new Types.ObjectId();
  const back = `${origin}/app/paiements?checkout=${id}`;
  const provider = pspProvider()!;
  const { payUrl, ref } =
    provider === 'mock'
      ? { payUrl: mockPayUrl(origin, String(id)), ref: `mock_${id}` }
      : await createKonnectPayment({
          amount,
          orderId: String(id),
          description: `Facture ${invoice.number} · ${invoice.terms.standName} · ${invoice.terms.storeName}`,
          webhook: `${origin}/api/campaigns/psp-webhook`,
          successUrl: back,
          failUrl: `${back}&failed=1`,
        });
  await PspCheckout.create({
    _id: id,
    invoiceId: invoice._id,
    campaignId: invoice.campaignId,
    companyId: invoice.companyId,
    provider,
    paymentRef: ref,
    payUrl,
    amount,
    expiresAt: new Date(Date.now() + CHECKOUT_LIFESPAN_MIN * 60_000),
    createdBy: new Types.ObjectId(company.id),
  });
  audit('campaign.payment_online_started', { actorId: company.id, campaignId, invoiceId, checkoutId: String(id), amount });
  return { payUrl, checkoutId: String(id) };
}

/**
 * Asks Konnect where a checkout stands and, once completed, adds the payment to the invoice, confirmed: the PSP
 * proves the money arrived, so the hypermarket has nothing to confirm. Safe to call any number of times (webhook,
 * return page, both at once): the invoice never gets the same reference twice. The amount recorded is what Konnect
 * says was paid.
 */
export async function settleCheckout(checkout: PspCheckoutDoc): Promise<CheckoutStatus> {
  if (checkout.status === 'paid') return 'paid';
  const p = checkout.provider === 'mock' ? mockPayment(checkout) : await getKonnectPayment(checkout.paymentRef);
  if (!p || !p.completed) {
    if (checkout.expiresAt.getTime() < Date.now() && checkout.status === 'open') {
      await PspCheckout.updateOne({ _id: checkout._id, status: 'open' }, { $set: { status: 'expired' } });
      return 'expired';
    }
    return checkout.status;
  }
  if (p.ref !== checkout.paymentRef || (p.orderId && p.orderId !== String(checkout._id))) {
    audit('campaign.payment_online_mismatch', { checkoutId: String(checkout._id), ref: checkout.paymentRef });
    return checkout.status;
  }

  const amount = normalizeTnd(p.amount);
  if (amount !== checkout.amount) audit('campaign.payment_online_amount_differs', { checkoutId: String(checkout._id), asked: checkout.amount, paid: amount });
  const now = new Date();
  // Atomic on the invoice: a second call finds the reference already there and adds nothing.
  const added = await CampaignInvoice.updateOne(
    { _id: checkout.invoiceId, 'payments.pspRef': { $ne: checkout.paymentRef } },
    {
      $push: {
        payments: {
          _id: new Types.ObjectId(),
          amount,
          paidOn: today(),
          method: 'en_ligne',
          reference: checkout.paymentRef.slice(0, 60),
          status: 'confirmed',
          confirmedAt: now,
          confirmedBy: null,
          disputedAt: null,
          disputeReason: null,
          pspRef: checkout.paymentRef,
          recordedBy: checkout.createdBy,
        },
      },
    },
  );
  await PspCheckout.updateOne({ _id: checkout._id }, { $set: { status: 'paid', paidAt: now } });
  if (added.modifiedCount) {
    audit('campaign.payment_online_received', { campaignId: String(checkout.campaignId), invoiceId: String(checkout.invoiceId), checkoutId: String(checkout._id), amount });
  }
  return 'paid';
}

/** The webhook: Konnect calls it with the payment reference. Unknown references are ignored. */
export async function settleByRef(ref: string): Promise<void> {
  const checkout = await PspCheckout.findOne({ provider: 'konnect', paymentRef: ref }).lean();
  if (checkout) await settleCheckout(checkout);
}

/** The brand is back from Konnect's page: where its payment stands (asked to Konnect, never taken from the URL). */
export async function checkoutStatus(company: Principal, checkoutId: string): Promise<{ status: CheckoutStatus; amount: number; campaignId: string; invoiceId: string }> {
  const checkout = Types.ObjectId.isValid(checkoutId)
    ? await PspCheckout.findOne({ _id: checkoutId, companyId: new Types.ObjectId(company.id) }).lean()
    : null;
  if (!checkout) throw new HttpError(404, 'Introuvable');
  const status = await settleCheckout(checkout);
  return { status, amount: checkout.amount, campaignId: String(checkout.campaignId), invoiceId: String(checkout.invoiceId) };
}

/** The brand's own mock checkout, for the simulated page. 404 outside mock mode or when it isn't the brand's. */
async function ownMockCheckout(company: Principal, checkoutId: string) {
  const checkout = env().pspMock && Types.ObjectId.isValid(checkoutId)
    ? await PspCheckout.findOne({ _id: checkoutId, companyId: new Types.ObjectId(company.id), provider: 'mock' }).lean()
    : null;
  if (!checkout) throw new HttpError(404, 'Introuvable');
  return checkout;
}

/** What the simulated payment page shows: the invoice paid and the amount. */
export async function mockCheckoutView(company: Principal, checkoutId: string) {
  const checkout = await ownMockCheckout(company, checkoutId);
  const invoice = await CampaignInvoice.findById(checkout.invoiceId, { number: 1, terms: 1 }).lean();
  return {
    id: String(checkout._id),
    amount: checkout.amount,
    status: checkout.status,
    number: invoice?.number ?? '',
    standName: invoice?.terms.standName ?? '',
    storeName: invoice?.terms.storeName ?? '',
    expired: checkout.expiresAt.getTime() < Date.now(),
  };
}

/**
 * Mock mode: the simulated page answers "paid" or "failed", like a card payment on Konnect. Only while the checkout is
 * open; the payment is then recorded by the same path as a real one (settleCheckout, from the return page).
 * Returns where to send the brand back.
 */
export async function simulatePayment(company: Principal, checkoutId: string, result: 'completed' | 'failed') {
  const checkout = await ownMockCheckout(company, checkoutId);
  if (checkout.expiresAt.getTime() < Date.now()) throw new HttpError(409, 'Cette page de paiement a expiré', 'CHECKOUT_EXPIRED');
  const row = await PspCheckout.updateOne({ _id: checkout._id, status: 'open' }, { $set: { mockResult: result } });
  if (!row.matchedCount) throw new HttpError(409, 'Ce paiement est déjà réglé', 'CHECKOUT_CLOSED');
  audit('campaign.payment_simulated', { actorId: company.id, checkoutId, result });
  return { returnUrl: `/app/paiements?checkout=${checkout._id}${result === 'failed' ? '&failed=1' : ''}` };
}
