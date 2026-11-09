import { env } from '../env';
import { HttpError } from '../http/errors';

/**
 * Konnect (konnect.network), a Tunisian payment service provider: card, e-DINAR and Konnect wallet. The app creates a
 * payment, sends the brand to Konnect's payment page, and afterwards asks Konnect for the real status. What the
 * webhook or the return URL says is never trusted on its own. API: https://docs.konnect.network (v2).
 */

/** How long the payment page accepts a payment, in minutes. */
export const CHECKOUT_LIFESPAN_MIN = 30;

/**
 * Who takes the payments: 'mock' (PSP_MODE=mock, outside production: a simulated page in the app), 'konnect' (both
 * keys set), or null (online payment hidden).
 */
export function pspProvider(): 'konnect' | 'mock' | null {
  if (env().pspMock) return 'mock';
  return env().konnect.apiKey && env().konnect.walletId ? 'konnect' : null;
}
export const pspConfigured = () => pspProvider() !== null;

/** The simulated payment page of a checkout (mock mode). */
export const mockPayUrl = (origin: string, checkoutId: string) => `${origin}/app/paiements/simulation?checkout=${checkoutId}`;

/** Konnect counts TND in millimes (integers). */
export const toMillimes = (tnd: number) => Math.round(tnd * 1000);
export const fromMillimes = (m: number) => m / 1000;

export interface PspPayment {
  ref: string;
  /** Only "completed" means the money was received. */
  completed: boolean;
  /** TND actually paid (the amount asked for, once completed). */
  amount: number;
  orderId: string | null;
}

/** Reads Konnect's GET /payments/:ref answer. Unknown shapes give `null` (treated as "not paid yet"). */
export function parseKonnectPayment(json: unknown): PspPayment | null {
  const p = (json as { payment?: Record<string, unknown> } | null)?.payment;
  if (!p || typeof p !== 'object') return null;
  const ref = typeof p.id === 'string' ? p.id : typeof p._id === 'string' ? p._id : null;
  const amount = typeof p.amount === 'number' ? p.amount : Number(p.amount);
  if (!ref || !Number.isFinite(amount)) return null;
  return { ref, completed: p.status === 'completed', amount: fromMillimes(amount), orderId: typeof p.orderId === 'string' ? p.orderId : null };
}

async function call(path: string, init?: { method: 'POST'; body: unknown }): Promise<unknown> {
  const { apiKey, apiUrl } = env().konnect;
  if (!apiKey) throw new HttpError(503, "Le paiement en ligne n'est pas configuré", 'PSP_DISABLED');
  let res: Response;
  try {
    res = await fetch(`${apiUrl}${path}`, {
      method: init?.method ?? 'GET',
      headers: { 'x-api-key': apiKey, ...(init && { 'Content-Type': 'application/json' }) },
      ...(init && { body: JSON.stringify(init.body) }),
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
    });
  } catch {
    throw new HttpError(502, "Le prestataire de paiement n'a pas répondu", 'PSP_FAILED');
  }
  if (!res.ok) {
    console.error('Konnect error', res.status, path, await res.text().catch(() => ''));
    throw new HttpError(502, 'Le prestataire de paiement a refusé la demande', 'PSP_FAILED');
  }
  return res.json();
}

/** Creates the payment and returns Konnect's payment page and reference. */
export async function createKonnectPayment(o: {
  amount: number;
  orderId: string;
  description: string;
  webhook: string;
  successUrl: string;
  failUrl: string;
}): Promise<{ payUrl: string; ref: string }> {
  const json = (await call('/payments/init-payment', {
    method: 'POST',
    body: {
      receiverWalletId: env().konnect.walletId,
      token: 'TND',
      amount: toMillimes(o.amount),
      type: 'immediate',
      description: o.description.slice(0, 280),
      acceptedPaymentMethods: ['wallet', 'bank_card', 'e-DINAR'],
      lifespan: CHECKOUT_LIFESPAN_MIN,
      checkoutForm: false,
      addPaymentFeesToAmount: false,
      orderId: o.orderId,
      webhook: o.webhook,
      silentWebhook: true,
      successUrl: o.successUrl,
      failUrl: o.failUrl,
      theme: 'light',
    },
  })) as { payUrl?: unknown; paymentRef?: unknown };
  if (typeof json.payUrl !== 'string' || typeof json.paymentRef !== 'string') throw new HttpError(502, 'Réponse inattendue du prestataire de paiement', 'PSP_FAILED');
  // Only ever send the brand to Konnect's own page.
  if (!/^https:\/\/([a-z0-9-]+\.)*konnect\.network\//i.test(json.payUrl)) throw new HttpError(502, 'Page de paiement inattendue', 'PSP_FAILED');
  return { payUrl: json.payUrl, ref: json.paymentRef };
}

export async function getKonnectPayment(ref: string): Promise<PspPayment | null> {
  return parseKonnectPayment(await call(`/payments/${encodeURIComponent(ref)}`));
}
