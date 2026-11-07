import { z } from 'zod';
import { eanFrom } from './ean';
import { batchId, objectId, PLACE_KINDS, text } from './schemas';

// Lot 5: consumables (products, samples, flyers, goodies), counted by quantity in each place. No server-only imports:
// client components read these.

export const SUPPLY_KINDS = ['product', 'sample', 'flyer', 'goodies'] as const;
export type SupplyKind = (typeof SUPPLY_KINDS)[number];
/** in: stocked in a depot; out: left with an order; received: arrived with an order; count: counted where it is. */
export const SUPPLY_MOVE_TYPES = ['in', 'out', 'received', 'count'] as const;
export type SupplyMoveType = (typeof SUPPLY_MOVE_TYPES)[number];
/** The consumables page's sorts: name (default), total stock, the ones running out first. */
export const SUPPLY_SORTS = ['name', 'stock', 'risk'] as const;
export type SupplySort = (typeof SUPPLY_SORTS)[number];

const ean = z.string().trim().transform((s, ctx) => eanFrom(s) ?? (ctx.addIssue({ code: 'custom', message: 'not a valid EAN-8 or EAN-13 barcode' }), z.NEVER));
const quantity = z.number().int().min(0).max(1_000_000);
/** When it was counted on the phone (a count made offline is sent later): at most a week ago. */
const countedAt = z.iso.datetime().refine((s) => { const ms = Date.parse(s); return ms <= Date.now() + 60_000 && ms >= Date.now() - 7 * 86_400_000; }, { message: 'must be within the last 7 days' });

export const createSupplyBody = z.strictObject({
  name: text(80).min(1),
  kind: z.enum(SUPPLY_KINDS),
  ean: ean.optional().describe('The barcode already printed on it, if any; default: a new in-house one, to print'),
  unitCostCents: z.number().int().min(0).max(100_000_000).optional().describe('What one costs, TND cents'),
  minStock: quantity.optional().describe('Below this on a site: an alert'),
});

export const updateSupplyBody = z
  .strictObject({
    name: text(80).min(1).optional(),
    kind: z.enum(SUPPLY_KINDS).optional(),
    ean: ean.nullable().optional().describe('null removes it'),
    unitCostCents: z.number().int().min(0).max(100_000_000).nullable().optional(),
    minStock: quantity.nullable().optional(),
    retired: z.boolean().optional().describe('true: no longer used, kept for its history'),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: 'nothing to change' });

export const stockBody = z.strictObject({
  batchId: batchId.describe('Chosen by the client; sending the same one again changes nothing'),
  type: z.enum(['in', 'count']).describe('in: add `quantity` to a depot; count: `quantity` is what is there now'),
  placeId: objectId,
  quantity,
  note: text(280).optional(),
});

export const countBody = z.strictObject({
  batchId: batchId.describe('Chosen by the phone; a count sent again (offline queue) is saved once'),
  counts: z.array(z.strictObject({ supplyId: objectId, counted: quantity })).min(1).max(200),
  at: countedAt.optional().describe('When it was counted; default: now'),
  by: text(80).optional().describe('Who counted (name)'),
});

// ---- Responses (documentation only). Keep in sync with the mappers in supplies.ts. ----

const placeRef = z.object({ id: z.string(), name: z.string(), kind: z.enum(PLACE_KINDS) });

export const supplyResponse = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(SUPPLY_KINDS),
  ean: z.string().nullable(),
  unitCostCents: z.number().nullable(),
  minStock: z.number().nullable(),
  retiredAt: z.string().nullable(),
  stock: z.array(z.object({ place: placeRef, quantity: z.number() })).describe('Where there is some (or less than none: counted short)'),
});

export const supplyMoveResponse = z.object({
  supplyId: z.string(),
  placeId: z.string(),
  type: z.enum(SUPPLY_MOVE_TYPES),
  delta: z.number(),
  counted: z.number().nullable(),
  orderId: z.string().nullable(),
  by: z.string(),
  at: z.string(),
});

export const suppliesResponse = z.object({
  supplies: z.array(supplyResponse),
  moves: z.array(supplyMoveResponse).describe('The last 90 days, oldest first: the forecast is made from them'),
});

export const countViewResponse = z.object({
  site: z.object({ name: z.string(), address: z.string(), city: z.string() }),
  supplies: z.array(supplyResponse.pick({ id: true, name: true, kind: true, ean: true })).describe('Every product of the brand: none is preset, the count is blind'),
  lastCount: z.object({ at: z.string(), by: z.string() }).nullable(),
});

/**
 * A new order to open filled in, from the URL, or undefined: `?site=<id>&supply=<id>:<qty>` (repeatable, a product
 * running out on a site) and/or `?campaign=<id>` (the campaign page of module 2: the order serves that campaign).
 */
export function orderPreset(site: unknown, supply: unknown, campaign?: unknown) {
  const id = /^[a-f\d]{24}$/i;
  const siteId = typeof site === 'string' && id.test(site) ? site : undefined;
  const campaignId = typeof campaign === 'string' && id.test(campaign) ? campaign : undefined;
  const supplies = siteId ? (Array.isArray(supply) ? supply : [supply]).flatMap((s) => {
    const [supplyId, n] = typeof s === 'string' ? s.split(':') : [];
    const quantity = Math.min(100_000, Math.round(Number(n)));
    return supplyId && id.test(supplyId) && quantity >= 1 ? [{ supplyId, quantity }] : [];
  }) : [];
  if (!supplies.length && !campaignId) return undefined;
  return { ...(supplies.length && { siteId }), supplies, ...(campaignId && { campaignId }) };
}

export type Supply = z.infer<typeof supplyResponse>;
/** A product the brand can order, with its stock in each depot (the new-order form leaves from the one that has it). */
export type SupplyOption = { id: string; name: string; depots?: Record<string, number> };
export const supplyOptions = (supplies: Supply[]): SupplyOption[] =>
  supplies.filter((s) => !s.retiredAt).map((s) => ({ id: s.id, name: s.name, depots: Object.fromEntries(s.stock.filter((x) => x.place.kind === 'depot').map((x) => [x.place.id, x.quantity])) }));
export type SupplyMove = z.infer<typeof supplyMoveResponse>;
export type CountView = z.infer<typeof countViewResponse>;
