import { z } from 'zod';
import { isRealDay } from '../teams/days';
import { DEPOSIT_STATES } from './agreement';
import { CHAIN_KEYS } from './chains';
import { FORECAST_STATUSES } from './forecast';
import { GOVERNORATE_IDS } from './governorates';
import { BUDGET_ALERTS, CAMPAIGN_OBJECTIVES, CAMPAIGN_STATUSES, CAMPAIGN_TYPES, CONTRACT_STATUSES, DECLARED_PAYMENT_METHODS, EXPENSE_CATEGORIES, EXPENSE_SOURCES, INVOICE_STATUSES, PAYMENT_METHODS, PAYMENT_STATUSES, PRODUCT_CATEGORIES, PROMOTER_LEVELS, RECEIPT_TYPES, SPACE_STATUSES, dayCount, sumTnd } from './types';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'doit être un identifiant de 24 caractères hexadécimaux');

/** A calendar day, "YYYY-MM-DD". */
const day = z.string().refine(isRealDay, 'doit être une date réelle au format AAAA-MM-JJ');

/** An amount in Tunisian dinars, up to 3 decimals (millimes). */
export const dinars = z
  .number()
  .positive()
  .max(1_000_000_000)
  .refine((v) => Math.abs(Math.round(v * 1000) - v * 1000) < 1e-6, '3 décimales au plus (millimes)');

const name = z.string().trim().min(2).max(80);
const client = z.string().trim().min(1).max(80);
const objective = z.enum(CAMPAIGN_OBJECTIVES);
const type = z.enum(CAMPAIGN_TYPES);
/** A brand's own objective or mission name (from its list). */
const ownLabel = z.string().trim().min(2).max(60);
const objectiveLabel = ownLabel.describe("The brand's own objective, instead of a standard `objective`");
const missionLabel = ownLabel.describe("The brand's own mission name; `type` is then the closest standard type (stands, bookings)");
/** Exactly one of the standard objective and the brand's own. */
const oneObjective = (b: { objective?: unknown; objectiveLabel?: unknown }) => (b.objective === undefined) !== (b.objectiveLabel === undefined);
const chain = z.enum(CHAIN_KEYS).describe('Testnet the stand contracts are signed on');
const category = z.enum(EXPENSE_CATEGORIES);

/** Promoters and logistics needed. Logistics items are priced from the catalogue by the server. */
const needs = z.strictObject({
  promoters: z.strictObject({ count: z.number().int().min(0).max(500), level: z.enum(PROMOTER_LEVELS).nullable() }),
  logistics: z
    .array(z.strictObject({ itemId: z.string().trim().min(1).max(120).describe('An item of the brand\'s catalogue: category:name of its equipment'), quantity: z.number().int().min(1).max(1000) }))
    .max(30)
    .refine((a) => new Set(a.map((x) => x.itemId)).size === a.length, 'chaque article une seule fois')
    .optional()
    .describe('Optional: equipment is planned in the logistics module (orders tied to the campaign). Left out: kept as is on an update, none on creation'),
});

/** What the campaign promotes: 1 to 5 categories, and up to 10 product names (optional). Each at most once. */
const products = z.strictObject({
  categories: z
    .array(z.enum(PRODUCT_CATEGORIES))
    .min(1)
    .max(5)
    .refine((a) => new Set(a).size === a.length, 'chaque catégorie une seule fois'),
  names: z
    .array(z.string().trim().min(2).max(80))
    .max(10)
    .refine((a) => new Set(a.map((n) => n.toLowerCase())).size === a.length, 'chaque produit une seule fois')
    .describe('Products promoted, e.g. "Yaourt fraise 125 g"; may be empty'),
});

const standId = z.string().trim().min(1).max(100);

/** Stands asked for at creation, each for days within the campaign (checked in the service). */
const standRequests = z
  .array(
    z.strictObject({ standId, from: day, to: day }).refine((b) => b.to >= b.from, { path: ['to'], message: 'doit être le même jour que from ou après' }),
  )
  .max(10)
  .refine((a) => new Set(a.map((x) => x.standId)).size === a.length, 'chaque stand une seule fois');

/** The planned budget split per category: each category at most once. The total is checked against the budget. */
export const allocations = z
  .array(z.strictObject({ category, amount: dinars }))
  .max(EXPENSE_CATEGORIES.length)
  .refine((a) => new Set(a.map((x) => x.category)).size === a.length, 'chaque catégorie une seule fois');

const fitsBudget = (b: { budget?: number; allocations?: { amount: number }[] | null }) =>
  !b.budget || !b.allocations || sumTnd(b.allocations.map((a) => a.amount)) <= b.budget;

/** The brand never sends its own id: the owner is always the caller. New campaigns are drafts unless `launch`. */
export const createCampaignBody = z
  .strictObject({
    name,
    client: client.describe('Who the campaign is run for'),
    objective: objective.optional(),
    objectiveLabel: objectiveLabel.optional(),
    type,
    missionLabel: missionLabel.optional(),
    products: products.optional().describe('What the campaign promotes (the form always sends it)'),
    chain: chain.optional().describe('Testnet the stand contracts are signed on (default: the first configured one); fixed once created'),
    needs,
    stands: standRequests.optional().describe('Stands to book right away (sent to the marketplace once the campaign exists)'),
    launch: z.boolean().optional().describe('Create it launched instead of as a draft'),
    budget: dinars.describe('Planned budget in TND'),
    allocations: allocations.optional().describe('Optional split of the budget per category; the total may not exceed the budget'),
    startsAt: day,
    endsAt: day.describe('Last day, inclusive'),
  })
  .refine((b) => b.endsAt >= b.startsAt, { path: ['endsAt'], message: 'doit être le même jour que startsAt ou après' })
  .refine(oneObjective, { path: ['objective'], message: 'indiquez objective ou objectiveLabel' })
  .refine(fitsBudget, { path: ['allocations'], message: 'le total ne peut pas dépasser le budget' });

/**
 * Any subset of the fields; `allocations: null` clears the split. Dates, the budget (never below what
 * is already spent) and the allocations are checked against the stored values in the service.
 */
export const updateCampaignBody = z
  .strictObject({
    name: name.optional(),
    client: client.optional(),
    objective: objective.optional().describe('Replaces the brand\'s own objective, if any'),
    objectiveLabel: objectiveLabel.optional().describe('Replaces the standard objective'),
    products: products.optional(),
    needs: needs.optional(),
    type: type.optional(),
    missionLabel: missionLabel.nullable().optional().describe('null: back to the standard name of `type`'),
    budget: dinars.optional(),
    allocations: allocations.nullable().optional(),
    startsAt: day.optional(),
    endsAt: day.optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'rien à modifier' })
  .refine((b) => b.objective === undefined || b.objectiveLabel === undefined, { path: ['objective'], message: 'indiquez objective ou objectiveLabel, pas les deux' })
  .refine((b) => !b.startsAt || !b.endsAt || b.endsAt >= b.startsAt, { path: ['endsAt'], message: 'doit être le même jour que startsAt ou après' })
  .refine(fitsBudget, { path: ['allocations'], message: 'le total ne peut pas dépasser le budget' });

/** What the AI needs to suggest campaigns: no personal data (product names only). Dates are optional (a week is assumed). */
export const ideasBody = z
  .strictObject({
    objective: objective.optional(),
    objectiveLabel: objectiveLabel.optional(),
    type: type.describe('Mission type chosen in the form: every idea keeps it'),
    missionLabel: missionLabel.optional(),
    products: products.optional().describe('What is promoted: the ideas are made for these products'), budget: dinars.describe('Budget in TND'), startsAt: day.optional(), endsAt: day.optional() })
  .refine((b) => !b.startsAt === !b.endsAt && (!b.startsAt || b.endsAt! >= b.startsAt), { path: ['endsAt'], message: 'indiquez les deux dates, la fin le même jour que le début ou après' })
  .refine(oneObjective, { path: ['objective'], message: 'indiquez objective ou objectiveLabel' });

/**
 * The AI marketing strategy: a total budget, 1 to 8 target governorates, a period of at most a year, the objective and
 * what is promoted. `web` lets the AI read Google Search results first (on by default).
 */
export const strategyBody = z
  .strictObject({
    budget: dinars.describe('Total budget for the whole plan, TND after tax'),
    governorates: z
      .array(z.enum(GOVERNORATE_IDS))
      .min(1)
      .max(8)
      .refine((a) => new Set(a).size === a.length, 'chaque gouvernorat une seule fois')
      .describe('Target zone'),
    startsAt: day,
    endsAt: day.describe('Last day, inclusive'),
    objective: objective.optional(),
    objectiveLabel: objectiveLabel.optional(),
    products,
    notes: z.string().trim().min(2).max(300).optional().describe('Anything the brand wants the AI to know (target, competitor, constraint)'),
    web: z.boolean().optional().describe('Let the AI search the web first (default true)'),
  })
  .refine((b) => b.endsAt >= b.startsAt, { path: ['endsAt'], message: 'doit être le même jour que startsAt ou après' })
  .refine((b) => b.endsAt < b.startsAt || dayCount(b.startsAt, b.endsAt) <= 366, { path: ['endsAt'], message: 'la période ne peut pas dépasser un an' })
  .refine(oneObjective, { path: ['objective'], message: 'indiquez objective ou objectiveLabel' });

/** The plans of a strategy to turn into draft campaigns, by their index. */
export const adoptStrategyBody = z.strictObject({
  plans: z
    .array(z.number().int().min(0).max(20))
    .min(1)
    .max(10)
    .refine((a) => new Set(a).size === a.length, 'chaque campagne une seule fois'),
});

/** A brand adds an objective or a mission to its own list. A mission names its closest standard type. */
export const presetBody = z
  .strictObject({
    kind: z.enum(['objective', 'mission']),
    label: ownLabel,
    baseType: type.optional().describe('Missions only: the closest standard type, used for stands and bookings'),
  })
  .refine((b) => (b.kind === 'mission') === (b.baseType !== undefined), { path: ['baseType'], message: 'obligatoire pour une mission, interdit pour un objectif' });

const preset = z.object({ id: z.string(), kind: z.enum(['objective', 'mission']), label: z.string(), baseType: type.nullable() });
export const presetResponse = preset;
export const presetListResponse = z.object({
  objectives: z.array(preset).describe("The brand's own objectives, oldest first"),
  missions: z.array(preset).describe("The brand's own missions, oldest first"),
});

export const listCampaignsQuery = z.strictObject({
  status: z.enum(CAMPAIGN_STATUSES).optional(),
  type: type.optional(),
  q: z.string().trim().min(1).max(80).optional().describe('Searches the name and the client'),
});

const label = z.string().trim().min(1).max(120);
const reference = z.string().trim().min(1).max(60);

/** An expense on one of the caller's campaigns. `spentOn` may not be in the future (checked in the service). */
export const createExpenseBody = z.strictObject({
  category,
  label,
  amount: dinars.describe('Amount in TND'),
  spentOn: day.describe('Day the money was spent; today or earlier'),
  reference: reference.optional().describe('Invoice or receipt number'),
  batchId: z.string().uuid().optional().describe('Given by the phone to an expense typed offline: sending it again adds nothing'),
});

/** Any subset of the fields; `reference: null` clears it. */
export const updateExpenseBody = z
  .strictObject({
    category: category.optional(),
    label: label.optional(),
    amount: dinars.optional(),
    spentOn: day.optional(),
    reference: reference.nullable().optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'rien à modifier' });

export const expenseParams = z.strictObject({ id: objectId, expenseId: objectId });

/** An expense about to be saved, checked for warnings first (nothing is written). */
export const checkExpenseBody = z.strictObject({
  category,
  amount: dinars.describe('Amount in TND'),
  spentOn: day,
  reference: reference.optional().describe('Invoice or receipt number'),
  expenseId: objectId.optional().describe('When editing: the expense itself, never compared with itself'),
});

export const expenseCheckResponse = z.strictObject({
  warnings: z.array(
    z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('duplicate'),
        reason: z.enum(['reference', 'amountDate']).describe('Same invoice number, or same amount within a day'),
        match: z.strictObject({ id: z.string(), label: z.string(), amount: z.number(), spentOn: z.string() }).describe('The expense it looks like'),
      }),
      z.strictObject({
        kind: z.literal('unusual'),
        usual: z.number().describe("The brand's median amount in this category, TND"),
        ratio: z.number().describe('How many times the usual amount, one decimal'),
      }),
    ]),
  ),
});

export const scanReceiptResponse = z.strictObject({
  amount: dinars.nullable(),
  spentOn: day.nullable(),
  supplier: z.string().trim().max(120).nullable(),
  reference: z.string().trim().max(60).nullable(),
  category: z.enum(EXPENSE_CATEGORIES).nullable(),
  confidence: z.enum(['high', 'medium', 'low']),
});
export type ScanReceiptResponse = z.infer<typeof scanReceiptResponse>;

// Response shapes (documentation only). Keep in sync with toCampaign in service.ts and toExpense in expenses.ts.
export const campaignResponse = z.object({
  id: z.string(),
  name: z.string(),
  client: z.string(),
  objective: objective.nullable().describe('null on older campaigns, or when the brand gave its own (objectiveLabel)'),
  objectiveLabel: z.string().nullable().describe("The brand's own objective"),
  missionLabel: z.string().nullable().describe("The brand's own mission name; `type` is its closest standard type"),
  products: z
    .object({ categories: z.array(z.enum(PRODUCT_CATEGORIES)), names: z.array(z.string()) })
    .nullable()
    .describe('What the campaign promotes; null when not given'),
  needs: z
    .object({
      promoters: z.object({ count: z.number(), level: z.enum(PROMOTER_LEVELS).nullable() }),
      logistics: z.array(z.object({ itemId: z.string(), label: z.string(), unitPrice: z.number(), quantity: z.number() })),
    })
    .nullable()
    .describe('Promoters and logistics asked for; null on older campaigns'),
  type,
  chain,
  budget: z.number().describe('Planned budget in TND'),
  allocations: z.array(z.object({ category, amount: z.number() })).describe('Budget split per category; empty when not split'),
  spent: z.number().describe('Total of the expenses in TND'),
  warnAt: z.number().describe('Alert threshold in % of the budget: the lowest threshold of its Finance envelope (80 by default)'),
  startsAt: z.string(),
  endsAt: z.string(),
  status: z.enum(CAMPAIGN_STATUSES),
  launchedAt: z.string().nullable(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const campaignListResponse = z.array(campaignResponse);

export const expenseResponse = z.object({
  id: z.string(),
  category,
  label: z.string(),
  amount: z.number(),
  spentOn: z.string(),
  reference: z.string().nullable(),
  receipt: z
    .object({ name: z.string(), type: z.enum(RECEIPT_TYPES), size: z.number().describe('Bytes') })
    .nullable()
    .describe('The attached receipt, downloadable at .../expenses/{expenseId}/receipt; null when none'),
  source: z.enum(EXPENSE_SOURCES).describe('manual: typed by the brand (editable). Otherwise reported by that module: read-only here'),
  createdAt: z.string(),
});

export const budgetResponse = z.object({
  campaign: campaignResponse,
  planned: z.number().describe('The budget in TND'),
  spent: z.number(),
  remaining: z.number().describe('Negative when the budget is exceeded'),
  percent: z.number().describe('Spent / planned, in %, rounded to one decimal'),
  alert: z.enum(BUDGET_ALERTS).describe('warning from campaign.warnAt % of the budget, over past it'),
  categories: z.array(
    z.object({
      category,
      allocated: z.number().nullable().describe('null when the budget is not split for this category'),
      estimated: z.number().nullable().describe('What the campaign plans for it: stands booked, promoters x days x rate, equipment; null when nothing is planned'),
      spent: z.number(),
      reported: z.number().describe('Part of `spent` added by other modules (stands, promoters, logistics)'),
      remaining: z.number().nullable(),
    }),
  ),
  expenses: z.array(expenseResponse).describe('Newest first'),
  addedId: z.string().optional().describe('After adding an expense: its id (also when a batchId was sent again), to attach a receipt to it'),
  forecast: z
    .object({
      status: z.enum(FORECAST_STATUSES).describe('not_enough_data below 2 expenses on 2 different days'),
      dailyRate: z.number().describe('Spending pace in TND per day (trend of the cumulative spend)'),
      projectedTotal: z.number().describe('Projected spend on the last day at this pace'),
      projectedPercent: z.number(),
      exhaustionDate: z.string().nullable().describe('Day the budget runs out at this pace, if before the end'),
      daysLeft: z.number(),
      basedOn: z.number().describe('Number of expenses used'),
    })
    .describe('Computed from the expenses, no AI'),
});

// Stands (marketplace, étudiant 1) and the spaces booked for a campaign.

/** BF-13 filters. The campaign's type and remaining period are added by the server. */
export const standQuery = z.strictObject({
  city: z.string().trim().min(1).max(60).optional(),
  maxPricePerDay: z.coerce.number().positive().max(1_000_000).optional().describe('TND per day'),
  minSurfaceM2: z.coerce.number().positive().max(10_000).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
});

export const standParams = z.strictObject({ id: objectId, standId });
export const spaceParams = z.strictObject({ id: objectId, spaceId: objectId });

/** BF-15: a stand for part or all of the campaign's remaining period. */
export const requestSpaceBody = z
  .strictObject({ standId, from: day, to: day })
  .refine((b) => b.to >= b.from, { path: ['to'], message: 'doit être le même jour que from ou après' });

const period = z.object({ from: z.string(), to: z.string() }).nullable().describe("The campaign's remaining bookable period; null once archived or over");
const nullablePrice = z.number().nullable();
export const standResponse = z.object({
  id: z.string(),
  hypermarketId: z.string(),
  storeName: z.string(),
  name: z.string(),
  city: z.string(),
  location: z.object({ lat: z.number(), lng: z.number() }),
  surfaceM2: z.number(),
  allowedTypes: z.array(type),
  prices: z.object({ perDay: nullablePrice, perWeek: nullablePrice, perCampaign: nullablePrice }),
  rating: z.number().nullable(),
  photoUrl: z.string().nullable(),
  view3dUrl: z.string().nullable().describe("The marketplace's 3D view of the space"),
});

export const campaignStandsResponse = z.object({
  period,
  stands: z.array(standResponse.extend({ estimate: nullablePrice.describe('Cheapest price for the period, TND') })),
});

export const standDetailResponse = z.object({
  stand: standResponse,
  period,
  typeAllowed: z.boolean(),
  available: z.boolean().describe('Free on the whole remaining period'),
  estimate: nullablePrice,
});

export const spaceResponse = z.object({
  id: z.string(),
  bookingId: z.string(),
  stand: z.object({ id: z.string(), name: z.string(), storeName: z.string(), city: z.string() }),
  from: z.string(),
  to: z.string(),
  status: z.enum(SPACE_STATUSES),
  estimatedPrice: nullablePrice,
  agreedPrice: nullablePrice.describe('Set at acceptance'),
  expenseId: z.string().nullable().describe('The "espaces" expense created at acceptance'),
  confirmedAt: z.string().nullable().describe('Set when the brand confirms the accepted price'),
  createdAt: z.string(),
});

/** BF-19: the brand's EIP-712 signature, made in the browser with its wallet, checked by the server before relaying. */
export const signContractBody = z.strictObject({
  wallet: z.string().regex(/^0x[a-fA-F0-9]{40}$/, 'must be a 0x wallet address').describe("The signer's wallet address (MetaMask), the one linked to their account"),
  signature: z.string().regex(/^0x[a-fA-F0-9]{130}$/, 'must be a 65-byte 0x signature').describe('EIP-712 SignAgreement signature'),
});

export const contractParams = z.strictObject({ id: objectId, contractId: objectId });

export const contractResponse = z.object({
  id: z.string(),
  campaignId: z.string(),
  campaignName: z.string(),
  spaceId: z.string(),
  status: z.enum(CONTRACT_STATUSES),
  stand: z.object({ id: z.string(), name: z.string(), storeName: z.string(), city: z.string() }),
  from: z.string(),
  to: z.string(),
  price: z.number().nullable().describe('Agreed price, fixed at acceptance'),
  hasPdf: z.boolean().describe('The PDF exists once the hypermarket accepted'),
  documentHash: z.string().nullable().describe('0x + SHA-256 of the PDF, what both parties sign'),
  agreementId: z.string().describe('The key of this contract on chain (CREATE2 salt of its StandAgreement)'),
  chain,
  contractAddress: z.string().nullable().describe("This rental's own StandAgreement contract"),
  registered: z.boolean().describe('Its StandAgreement exists on chain (created once both wallets are known)'),
  registerTx: z.string().nullable().describe('Creation of its StandAgreement on chain; null before, or if recovered without its transaction'),
  brandWallet: z.string().nullable(),
  hypermarketWallet: z.string().nullable(),
  brandSignedAt: z.string().nullable(),
  brandSignTx: z.string().nullable(),
  hypermarketSignedAt: z.string().nullable(),
  hypermarketSignTx: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  expiredAt: z.string().nullable(),
  depositAmount: z.string().nullable().describe("The hypermarket's deposit, in the chain's native unit (wei; tinybar on Hedera); null before registration or for contracts from before deposits"),
  depositState: z.enum(DEPOSIT_STATES).describe('none, held (paid, in the contract), refunded, forfeited (to the brand), released (back after the rental)'),
  depositPaidAt: z.string().nullable(),
  depositTx: z.string().nullable(),
  withdrawnAt: z.string().nullable().describe('The hypermarket withdrew from the rental on chain'),
  withdrawTx: z.string().nullable(),
  cardMinted: z.boolean().describe("The brand's collection card (NFT) is minted: both signatures and the deposit are in"),
  createdAt: z.string(),
});

/** A transaction the hypermarket sent from its own wallet (deposit or withdrawal), for the app to record its result. */
export const contractChainTxBody = z.strictObject({
  action: z.enum(['deposit', 'withdraw']),
  tx: z.string().regex(/^0x[a-fA-F0-9]{64}$/, 'must be a 0x transaction hash'),
});

/** The brand's collection card, drawn on chain. */
export const contractCardResponse = z.object({
  name: z.string(),
  image: z.string().describe('data:image/svg+xml;base64,… as the RentalCard contract draws it'),
  chain,
});

export const createCampaignResponse = z.object({
  campaign: campaignResponse,
  spaces: z.array(spaceResponse).describe('Stands requested from the marketplace'),
  failedStands: z.array(z.object({ standId: z.string(), code: z.string() })).describe('Stands that could not be requested, with the reason'),
});

/** BF-20: the result of checking a contract against the blockchain; each check is reported. */
export const contractVerificationResponse = z.object({
  certified: z.boolean().describe('All checks pass'),
  registered: z.boolean(),
  fileMatches: z.boolean().describe('The stored PDF hashes to the registered document hash'),
  signedByBoth: z.boolean(),
  partiesMatch: z.boolean().describe('The wallets on chain are the ones the app recorded'),
  pdfHash: z.string().describe('SHA-256 of the stored PDF, recomputed now'),
  onChainHash: z.string().nullable(),
  registeredAt: z.string().nullable(),
  brandSignedAt: z.string().nullable(),
  hypermarketSignedAt: z.string().nullable(),
  chain,
  contractAddress: z.string(),
  checkedAt: z.string(),
});

// Invoices and payments (BF-22 to 26).

export const invoiceParams = z.strictObject({ id: objectId, invoiceId: objectId });
export const paymentParams = z.strictObject({ id: objectId, invoiceId: objectId, paymentId: objectId });

/** BF-24: a payment against an invoice; never more than what is left to pay (checked in the service). */
export const recordPaymentBody = z.strictObject({
  amount: dinars.describe('Amount paid in TND'),
  paidOn: day.describe('Day of the payment; today or earlier'),
  method: z.enum(DECLARED_PAYMENT_METHODS).describe('Online payments are recorded by the app, never declared'),
  reference: z.string().trim().min(1).max(60).optional().describe('Transfer or cheque number'),
});

const paymentView = z.object({
  id: z.string(),
  amount: z.number(),
  paidOn: z.string(),
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().nullable(),
  status: z.enum(PAYMENT_STATUSES).default('declared'),
  confirmedAt: z.string().nullable().default(null),
  disputedAt: z.string().nullable().default(null),
  disputeReason: z.string().nullable().default(null),
});

export const invoiceResponse = z.object({
  id: z.string(),
  campaignId: z.string(),
  contractId: z.string(),
  number: z.string().describe('FAC-YYYY-NNNN'),
  amount: z.number(),
  paid: z.number().describe('Confirmed plus declared; a disputed payment is not paid'),
  confirmed: z.number().describe('Confirmed by the hypermarket'),
  awaiting: z.number().describe('Declared by the brand, awaiting the hypermarket'),
  remaining: z.number().describe('What the brand may still declare'),
  status: z.enum(INVOICE_STATUSES).describe('Derived: overdue once the due day has passed with something left to pay'),
  issuedOn: z.string(),
  dueOn: z.string(),
  terms: z.object({ campaignName: z.string(), client: z.string(), standName: z.string(), storeName: z.string(), city: z.string(), hypermarketId: z.string().optional(), from: z.string(), to: z.string() }),
  payments: z.array(paymentView).describe('Newest first'),
});

export const paymentHistoryEntry = paymentView.extend({ invoiceId: z.string(), campaignId: z.string(), number: z.string(), campaignName: z.string(), standName: z.string() });

// Shared with client components (this file has no server-only imports).
export type CampaignView = z.infer<typeof campaignResponse>;
export type ExpenseView = z.infer<typeof expenseResponse>;
export type BudgetView = z.infer<typeof budgetResponse>;
export type CreateCampaignBody = z.infer<typeof createCampaignBody>;
export type UpdateCampaignBody = z.infer<typeof updateCampaignBody>;
export type ListCampaignsQuery = z.infer<typeof listCampaignsQuery>;
export type CreateExpenseBody = z.infer<typeof createExpenseBody>;
export type UpdateExpenseBody = z.infer<typeof updateExpenseBody>;
export type CheckExpenseBody = z.infer<typeof checkExpenseBody>;
export type ExpenseCheckView = z.infer<typeof expenseCheckResponse>;
export type StandQuery = z.infer<typeof standQuery>;
export type RequestSpaceBody = z.infer<typeof requestSpaceBody>;
export type StandView = CampaignStandsView['stands'][number];
export type CampaignStandsView = z.infer<typeof campaignStandsResponse>;
export type StandDetailView = z.infer<typeof standDetailResponse>;
export type SpaceView = z.infer<typeof spaceResponse>;
export type CreateCampaignView = z.infer<typeof createCampaignResponse>;
export type NeedsInput = z.infer<typeof needs>;
export type IdeasBody = z.infer<typeof ideasBody>;
export type StrategyBody = z.infer<typeof strategyBody>;
export type AdoptStrategyBody = z.infer<typeof adoptStrategyBody>;
export type PresetBody = z.infer<typeof presetBody>;
export type PresetView = z.infer<typeof presetResponse>;
export type PresetListView = z.infer<typeof presetListResponse>;
export type ContractView = z.infer<typeof contractResponse>;
export type ContractVerification = z.infer<typeof contractVerificationResponse>;
export type InvoiceView = z.infer<typeof invoiceResponse>;
export type PaymentHistoryEntry = z.infer<typeof paymentHistoryEntry>;
export type RecordPaymentBody = z.infer<typeof recordPaymentBody>;

/** BF-29: what one unit sold brings the brand (ROI); null clears it. */
export const unitValueBody = z.strictObject({ unitValue: dinars.nullable().describe('TND per unit sold: margin or price') });
export const unitValueResponse = z.object({ unitValue: z.number().nullable() });

/** Online payment (Konnect). */
export const checkoutParams = z.strictObject({ checkoutId: objectId });
export const checkoutStartResponse = z.object({ payUrl: z.string().describe("Konnect's payment page"), checkoutId: z.string() });
export const checkoutStatusResponse = z.object({
  status: z.enum(['open', 'paid', 'expired']),
  amount: z.number(),
  campaignId: z.string(),
  invoiceId: z.string(),
});
export type CheckoutStatusView = z.infer<typeof checkoutStatusResponse>;
export const simulatePaymentBody = z.strictObject({ result: z.enum(['completed', 'failed']) });
export const simulatePaymentResponse = z.object({ returnUrl: z.string() });
// Not strict: Konnect may add parameters of its own.
export const pspWebhookQuery = z.object({ payment_ref: z.string().trim().min(1).max(100) });

export const disputePaymentBody = z.strictObject({
  reason: z.string().trim().min(3).max(250).describe('Motif de contestation du paiement'),
});
export type DisputePaymentBody = z.infer<typeof disputePaymentBody>;
