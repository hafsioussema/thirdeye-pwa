import { z } from 'zod';
import { CODE_PATTERN } from './codes';

// Module 5, logistics: the brand's physical equipment, followed piece by piece from depot to stand and back.
// No server-only imports: client components read the constants and types from here.

export const PLACE_KINDS = ['depot', 'site'] as const;
export const ASSET_CATEGORIES = ['kiosk', 'counter', 'rollup', 'totem', 'tablet', 'screen', 'fridge', 'lighting', 'furniture', 'other'] as const;
export const ASSET_CONDITIONS = ['good', 'worn', 'damaged'] as const;
/** Where a piece is. `depot` and `site` need a place of that kind; `transit` may name where it is going. */
export const ASSET_STATUSES = ['depot', 'transit', 'site', 'maintenance', 'lost'] as const;

export type PlaceKind = (typeof PLACE_KINDS)[number];
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];
export type AssetCondition = (typeof ASSET_CONDITIONS)[number];
export type AssetStatus = (typeof ASSET_STATUSES)[number];

/** Which place kind a status needs (null: no place, or optional for transit). */
export const PLACE_FOR_STATUS: Record<AssetStatus, PlaceKind | null> = { depot: 'depot', transit: null, site: 'site', maintenance: null, lost: null };

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'must be a 24-character hex id');
const text = (max: number) => z.string().trim().max(max);

export const code = z.string().trim().toUpperCase().regex(CODE_PATTERN, 'must be a 6-character asset code');
export const codeParams = z.strictObject({ code });

/** A scan position, only when the person agreed to share it. */
export const gps = z.strictObject({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100000).optional() });

// ---- Places ----

export const createPlaceBody = z.strictObject({
  kind: z.enum(PLACE_KINDS),
  name: text(80).min(1),
  address: text(160).optional(),
  city: text(60).optional(),
});

export const updatePlaceBody = z
  .strictObject({ name: text(80).min(1).optional(), address: text(160).optional(), city: text(60).optional(), archived: z.boolean().optional() })
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: 'nothing to change' });

// ---- Assets ----

/** Several identical pieces at once (e.g. 5 roll-ups), each with its own code and label. */
export const createAssetsBody = z.strictObject({
  name: text(80).min(1),
  category: z.enum(ASSET_CATEGORIES),
  quantity: z.number().int().min(1).max(50),
  placeId: objectId.describe('The depot they are stored in'),
  valueCents: z.number().int().min(0).max(100_000_000).optional().describe('Replacement value of one piece, TND cents'),
  note: text(280).optional(),
});

export const listAssetsQuery = z.strictObject({
  status: z.enum(ASSET_STATUSES).optional(),
  category: z.enum(ASSET_CATEGORIES).optional(),
  placeId: objectId.optional(),
  q: text(80).optional().describe('Name or code contains'),
});

export const destination = z
  .strictObject({ status: z.enum(ASSET_STATUSES), placeId: objectId.optional() })
  .refine((d) => !(PLACE_FOR_STATUS[d.status] && !d.placeId), { path: ['placeId'], message: 'is required for this status' })
  .refine((d) => !(d.placeId && (d.status === 'maintenance' || d.status === 'lost')), { path: ['placeId'], message: 'must be empty for this status' });

/** One scan session ("these 8 pieces go to site X"). Codes from another brand come back as notFound. */
export const moveAssetsBody = z.strictObject({
  codes: z.array(code).min(1).max(100),
  to: destination,
  note: text(280).optional(),
  gps: gps.optional(),
});

export const conditionBody = z.strictObject({ condition: z.enum(ASSET_CONDITIONS), note: text(280).optional(), gps: gps.optional() });

// ---- Responses (documentation only). Keep in sync with the mappers in assets.ts. ----

export const placeResponse = z.object({
  id: z.string(),
  kind: z.enum(PLACE_KINDS),
  name: z.string(),
  address: z.string(),
  city: z.string(),
  archived: z.boolean(),
  assets: z.number().describe('Pieces currently there'),
});

const placeRef = z.object({ id: z.string(), name: z.string(), kind: z.enum(PLACE_KINDS) }).nullable();

export const assetResponse = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  category: z.enum(ASSET_CATEGORIES),
  condition: z.enum(ASSET_CONDITIONS),
  status: z.enum(ASSET_STATUSES),
  place: placeRef,
  valueCents: z.number().nullable(),
  note: z.string(),
  updatedAt: z.string(),
});

export const assetEventResponse = z.object({
  id: z.string(),
  type: z.enum(['created', 'moved', 'condition']),
  from: z.object({ status: z.enum(ASSET_STATUSES), place: placeRef }).nullable(),
  to: z.object({ status: z.enum(ASSET_STATUSES), place: placeRef }).nullable(),
  condition: z.enum(ASSET_CONDITIONS).nullable(),
  note: z.string(),
  gps: z.object({ lat: z.number(), lng: z.number(), accuracy: z.number().nullable() }).nullable(),
  by: z.string().describe('Name of who did it'),
  at: z.string(),
});

export const passportResponse = z.object({ asset: assetResponse, events: z.array(assetEventResponse) });
export const movesResponse = z.object({ moved: z.array(assetResponse), notFound: z.array(z.string()) });

export type Place = z.infer<typeof placeResponse>;
export type Asset = z.infer<typeof assetResponse>;
export type AssetEventView = z.infer<typeof assetEventResponse>;
export type Passport = z.infer<typeof passportResponse>;
