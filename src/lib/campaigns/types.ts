// Shared by the model, the schemas and client components: no server-only imports here.

/** The kinds of field mission a campaign runs. A fixed list for now; it can become a collection later. */
export const CAMPAIGN_TYPES = ['degustation', 'vente_directe', 'animation', 'lancement_produit', 'street_marketing'] as const;
export type CampaignType = (typeof CAMPAIGN_TYPES)[number];

export const CAMPAIGN_STATUSES = ['draft', 'planned', 'active', 'finished', 'archived'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/** Planned and active campaigns: the ones whose budget is engaged. */
export const isEngaged = (c: { status: CampaignStatus }) => c.status === 'planned' || c.status === 'active';

/** Budget lines: what an expense pays for, and how the planned budget can be split. */
export const EXPENSE_CATEGORIES = ['espaces', 'promoteurs', 'materiel', 'logistique', 'autre'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/**
 * Where an expense comes from: typed by the brand (`manual`), or reported by another module for this campaign (an
 * accepted stand, promoters' work, logistics). Only manual expenses can be changed or removed by the brand; the others
 * change in their module.
 */
export const EXPENSE_SOURCES = ['manual', 'stand', 'promoters', 'logistics'] as const;
export type ExpenseSource = (typeof EXPENSE_SOURCES)[number];

/** ok, warning (from the campaign's alert threshold), over (past the budget): see alertFor. */
export const BUDGET_ALERTS = ['ok', 'warning', 'over'] as const;
export type BudgetAlert = (typeof BUDGET_ALERTS)[number];
export const WARNING_RATIO = 0.8;

/** Money normalization in millimes (integers): eliminates IEEE-754 floating point drift on storage. */
export const toMillimes = (tnd: number): number => Math.round(tnd * 1000);
export const fromMillimes = (millimes: number): number => Math.round(millimes) / 1000;
export const normalizeTnd = (amount: number): number => Math.round(amount * 1000) / 1000;

/** Tunisian fiscal constants (Code de la TVA et droit de timbre fiscal tunisien). */
export const TUNISIAN_TAX_RATE = 0.19; // TVA 19%
export const TUNISIAN_STAMP_DUTY = 1.0; // Droit de timbre fiscal 1,000 TND
export const PLATFORM_FISCAL_ID = '1845923/A/M/000'; // Matricule fiscal officiel

/** Computes Tunisian B2B tax breakdown from base HT price in TND. */
export function computeTunisianTaxes(priceHt: number) {
  const ht = normalizeTnd(priceHt);
  const tva = normalizeTnd(ht * TUNISIAN_TAX_RATE);
  const timbre = TUNISIAN_STAMP_DUTY;
  const ttc = sumTnd([ht, tva, timbre]);
  return { ht, tva, timbre, ttc, fiscalId: PLATFORM_FISCAL_ID };
}

/**
 * THE budget rule: campaign budgets are after tax (TTC). A marketplace price is before tax (HT); what it costs the
 * campaign is its TTC, the same total its contract and invoice carry.
 */
export const withTaxes = (priceHt: number): number => computeTunisianTaxes(priceHt).ttc;

/** Money is summed in millimes (integers) and rounded back, so 0.1 + 0.2 never shows as 0.30000000000000004. */
export const sumTnd = (amounts: number[]) => amounts.reduce((s, a) => s + Math.round(a * 1000), 0) / 1000;

/** `amount` times `n`, in millimes like sumTnd. */
export const timesTnd = (amount: number, n: number) => (Math.round(amount * 1000) * n) / 1000;

/** Spent / budget in %, one decimal. */
export const percentOf = (spent: number, budget: number) => (budget > 0 ? Math.round((spent / budget) * 1000) / 10 : 0);

const DAY_MS = 86_400_000;
const dayIndex = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;

/** Days from `from` to `to`, both included ("YYYY-MM-DD"). */
export const dayCount = (from: string, to: string) => dayIndex(to) - dayIndex(from) + 1;

/**
 * The cheapest way to pay a stand for a period: per day, per started week, or the whole-campaign price.
 * null when the stand proposes none of them. An estimate: the marketplace fixes the agreed price at acceptance.
 */
export function estimatePrice(prices: { perDay: number | null; perWeek: number | null; perCampaign: number | null }, from: string, to: string): number | null {
  const days = dayCount(from, to);
  const options = [
    prices.perDay === null ? null : timesTnd(prices.perDay, days),
    prices.perWeek === null ? null : timesTnd(prices.perWeek, Math.ceil(days / 7)),
    prices.perCampaign,
  ].filter((p): p is number => p !== null);
  return options.length ? Math.min(...options) : null;
}

/** estimatePrice as the campaign's budget counts it: after tax (TTC). null when the stand proposes no price. */
export function estimateWithTaxes(prices: Parameters<typeof estimatePrice>[0], from: string, to: string): number | null {
  const ht = estimatePrice(prices, from, to);
  return ht === null ? null : withTaxes(ht);
}

/** Where a campaign is in its calendar (days as "YYYY-MM-DD", inclusive): day 0 before it starts, `total` once over. */
export function timeProgress(startsAt: string, endsAt: string, today: string) {
  const total = dayCount(startsAt, endsAt);
  const day = Math.min(total, Math.max(0, dayIndex(today) - dayIndex(startsAt) + 1));
  return { day, total, percent: percentOf(day, total), startsIn: Math.max(0, dayIndex(startsAt) - dayIndex(today)) };
}

/** Spending runs ahead of the calendar when the budget used is more than 10 points past the time elapsed. */
export const isAheadOfPace = (budgetPercent: number, timePercent: number) => budgetPercent > timePercent + 10;

/**
 * ok below `warnAt` % of the budget, warning from it up to the budget, over past it. `warnAt` is the campaign's own
 * alert threshold: the lowest threshold of its Finance envelope (CampaignView.warnAt), 80 % unless changed there. One
 * rule for the campaign page, the dashboard and Finance.
 */
export function alertFor(spent: number, budget: number, warnAt = WARNING_RATIO * 100): BudgetAlert {
  if (spent > budget) return 'over';
  return spent >= (budget * warnAt) / 100 ? 'warning' : 'ok';
}

/** Receipts (justificatifs) attached to an expense: a photo or a PDF, checked from the file's own bytes. */
export const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
export type ReceiptType = (typeof RECEIPT_TYPES)[number];
export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;

/** A booked stand as Campaigns follows it (mirrors the marketplace's BookingStatus). */
export const SPACE_STATUSES = ['pending', 'negotiating', 'accepted', 'refused', 'cancelled'] as const;
export type SpaceStatus = (typeof SPACE_STATUSES)[number];
/** Still running: can be cancelled, and blocks the stand's slot. */
export const OPEN_SPACE_STATUSES: readonly SpaceStatus[] = ['pending', 'negotiating', 'accepted'];

/** Why a campaign runs: a measurable result, never an action (that is the type). A fixed list, so campaigns compare. */
export const CAMPAIGN_OBJECTIVES = ['notoriete', 'ventes', 'conquete', 'fidelisation', 'contacts', 'image'] as const;
export type CampaignObjective = (typeof CAMPAIGN_OBJECTIVES)[number];
export const isObjective = (v: unknown): v is CampaignObjective => CAMPAIGN_OBJECTIVES.includes(v as CampaignObjective);

/** Kinds of products a campaign promotes (hypermarket departments). Labels: messages, Campaigns.productCategories. */
export const PRODUCT_CATEGORIES = [
  'produits_laitiers',
  'boissons',
  'epicerie',
  'biscuits_confiserie',
  'produits_frais',
  'surgeles',
  'hygiene_beaute',
  'entretien',
  'bebe',
  'electromenager',
  'high_tech',
  'textile',
  'animalerie',
  'autre',
] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

/** What a campaign promotes: one or more categories, and the products' names when the brand gives them. */
export type CampaignProducts = { categories: ProductCategory[]; names: string[] };

/** Promoter career levels (étudiant 3), lowest first. */
export const PROMOTER_LEVELS = ['debutant', 'confirme', 'senior'] as const;
export type PromoterLevel = (typeof PROMOTER_LEVELS)[number];

/** What a campaign needs on the ground, chosen at creation: promoters and logistics items (priced when chosen). */
export type CampaignNeeds = {
  promoters: { count: number; level: PromoterLevel | null };
  logistics: { itemId: string; label: string; unitPrice: number; quantity: number }[];
};

/** Estimated cost of the needs over `days`: promoters at their daily rate, logistics items once. */
export function needsCost(needs: CampaignNeeds, days: number, dailyRate: number): { promoters: number; logistics: number } {
  return {
    promoters: timesTnd(dailyRate, needs.promoters.count * days),
    logistics: sumTnd(needs.logistics.map((l) => timesTnd(l.unitPrice, l.quantity))),
  };
}

/**
 * What the campaign planned to spend per category, from what the brand asked for: the stands it booked (agreed price,
 * else our estimate), promoters x days x daily rate, and the equipment. null when nothing is planned for a category
 * (logistics tours and "autre" are only known once spent).
 */
export function estimateByCategory(p: { standPrices: number[]; needs: CampaignNeeds | null; days: number; dailyRate: number }): Record<ExpenseCategory, number | null> {
  const needs = p.needs ? needsCost(p.needs, p.days, p.dailyRate) : null;
  return {
    espaces: p.standPrices.length ? sumTnd(p.standPrices) : null,
    promoteurs: p.needs && p.needs.promoters.count > 0 ? needs!.promoters : null,
    materiel: p.needs && p.needs.logistics.length > 0 ? needs!.logistics : null,
    logistique: null,
    autre: null,
  };
}

/**
 * A booking contract's state, derived (never stored, so it can't go stale): it exists from the stand request, gets its
 * PDF when the hypermarket accepts, then each party signs. A refused or cancelled booking cancels an unsigned contract.
 */
export const CONTRACT_STATUSES = ['pending', 'to_sign', 'brand_signed', 'hypermarket_signed', 'signed', 'cancelled', 'expired'] as const;
export const CONTRACT_EXPIRATION_DAYS = 7;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];
export function contractStatusOf(
  c: {
    cancelledAt?: unknown;
    expiredAt?: unknown;
    documentHash?: unknown;
    brandSignedAt?: unknown;
    hypermarketSignedAt?: unknown;
    withdrawnAt?: unknown;
    createdAt?: Date | string;
  },
  now = new Date(),
): ContractStatus {
  if (c.withdrawnAt) return 'cancelled'; // the hypermarket withdrew on chain, even from a signed rental
  if (c.brandSignedAt && c.hypermarketSignedAt) return 'signed';
  if (c.cancelledAt) return 'cancelled';
  if (c.expiredAt) return 'expired';
  if (!c.documentHash) return 'pending';
  if (c.createdAt) {
    const created = typeof c.createdAt === 'string' ? new Date(c.createdAt) : c.createdAt;
    if (now.getTime() - created.getTime() > CONTRACT_EXPIRATION_DAYS * 86_400_000) {
      return 'expired';
    }
  }
  if (c.brandSignedAt) return 'brand_signed';
  return c.hypermarketSignedAt ? 'hypermarket_signed' : 'to_sign';
}

/**
 * A contract that is over before both parties signed (expired, or cancelled with its booking): its stand must never be
 * engaged again (no "espaces" expense, no new PDF), whatever the marketplace still says about the booking.
 */
export const isDeadContract = (c: Parameters<typeof contractStatusOf>[0], now = new Date()) => {
  const s = contractStatusOf(c, now);
  return s === 'expired' || s === 'cancelled';
};

/** Invoices (BF-22 to 26): one per fully signed contract, due this many days after it is issued. */
export const INVOICE_DUE_DAYS = 15;
/** What the brand can declare by hand. The hypermarket then confirms or disputes it. */
export const DECLARED_PAYMENT_METHODS = ['virement', 'cheque', 'carte', 'especes'] as const;
/** Plus `en_ligne`: paid through the PSP (Konnect), recorded by the app itself and confirmed from the start. */
export const PAYMENT_METHODS = [...DECLARED_PAYMENT_METHODS, 'en_ligne'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ['declared', 'confirmed', 'disputed'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** An invoice's state, derived from its payments and due day (never stored, so "overdue" needs no scheduled job). */
export const INVOICE_STATUSES = ['unpaid', 'declared', 'disputed', 'partial', 'paid', 'overdue'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

/**
 * A payment's status. Payments recorded before the hypermarket could confirm them have none: they count as confirmed
 * (recording one meant "paid" back then).
 */
export const paymentStatusOf = (p: { status?: PaymentStatus | null }): PaymentStatus => p.status ?? 'confirmed';

/**
 * What an invoice's payments add up to: `confirmed` by the hypermarket, `declared` by the brand and awaiting
 * confirmation, `disputed` by the hypermarket. A disputed payment counts for nothing: the brand pays again.
 */
export function paymentTotals(payments: { amount: number; status?: PaymentStatus | null }[]) {
  const of = (s: PaymentStatus) => sumTnd(payments.filter((p) => paymentStatusOf(p) === s).map((p) => p.amount));
  return { confirmed: of('confirmed'), declared: of('declared'), disputed: of('disputed'), hasDispute: payments.some((p) => paymentStatusOf(p) === 'disputed') };
}

/**
 * The status, most decisive first: paid once the hypermarket confirmed it all; disputed while a contested payment
 * leaves something to settle; declared when the brand declared the rest (it is waiting on the hypermarket, so not
 * "overdue"); then overdue after the due day, partial, unpaid. `payments` as a number = that much confirmed.
 */
export function invoiceStatusOf(
  amount: number,
  payments: { amount: number; status?: PaymentStatus | null }[] | number,
  dueOn: string,
  today: string,
): InvoiceStatus {
  const list = Array.isArray(payments) ? payments : [{ amount: Number(payments) || 0, status: 'confirmed' as const }];
  const { confirmed, declared, hasDispute } = paymentTotals(list);
  const covered = sumTnd([confirmed, declared]);

  if (confirmed >= amount) return 'paid';
  if (hasDispute) return 'disputed';
  if (covered >= amount) return 'declared';
  if (today > dueOn) return 'overdue';
  if (covered > 0) return 'partial';
  return 'unpaid';
}
