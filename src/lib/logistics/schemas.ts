import { z } from 'zod';
import { CODE_PATTERN } from './codes';

// Module 5, logistics: the brand's physical equipment, followed piece by piece from depot to stand and back.
// No server-only imports: client components read the constants and types from here.

export const PLACE_KINDS = ['depot', 'site'] as const;
export const ASSET_CATEGORIES = ['kiosk', 'counter', 'rollup', 'totem', 'tablet', 'screen', 'fridge', 'lighting', 'furniture', 'other'] as const;
export const ASSET_CONDITIONS = ['good', 'worn', 'damaged'] as const;
/** Where a piece is. `depot` and `site` need a place of that kind; `transit` may name where it is going. */
export const ASSET_STATUSES = ['depot', 'transit', 'site', 'maintenance', 'lost'] as const;

/** A repair file (lot 6): to repair, at the repairer, repaired, or beyond repair (the piece is retired). */
export const REPAIR_STATUSES = ['todo', 'at_repairer', 'done', 'scrapped'] as const;
export type RepairStatus = (typeof REPAIR_STATUSES)[number];
export const OPEN_REPAIR: readonly RepairStatus[] = ['todo', 'at_repairer'];

export const ASSET_SORTS = ['recent', 'name', 'code', 'category', 'value'] as const;
export type AssetSort = (typeof ASSET_SORTS)[number];
export type PlaceKind = (typeof PLACE_KINDS)[number];
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];
export type AssetCondition = (typeof ASSET_CONDITIONS)[number];
export type AssetStatus = (typeof ASSET_STATUSES)[number];

/** Which place kind a status needs (null: no place, or optional for transit). */
export const PLACE_FOR_STATUS: Record<AssetStatus, PlaceKind | null> = { depot: 'depot', transit: null, site: 'site', maintenance: null, lost: null };

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'must be a 24-character hex id');
export const text = (max: number) => z.string().trim().max(max);

export const code = z.string().trim().toUpperCase().regex(CODE_PATTERN, 'must be a 6-character asset code');
export const codeParams = z.strictObject({ code });

/** A point on the map (WGS 84). */
export const latLng = z.strictObject({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

/** A scan position, only when the person agreed to share it. */
export const gps = z.strictObject({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100000).optional() });

// ---- Places ----

export const createPlaceBody = z.strictObject({
  kind: z.enum(PLACE_KINDS),
  name: text(80).min(1),
  address: text(160).optional(),
  city: text(60).optional(),
  location: latLng.nullable().optional().describe('The pin on the map'),
});

export const updatePlaceBody = z
  .strictObject({
    name: text(80).min(1).optional(),
    address: text(160).optional(),
    city: text(60).optional(),
    location: latLng.nullable().optional().describe('null removes the pin'),
    archived: z.boolean().optional(),
    newCountLink: z.literal(true).optional().describe("A site: a new count QR; the one printed before stops working"),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: 'nothing to change' });

// ---- Assets ----

/** A piece's own size for loading, in cm (lot 3); null goes back to its category's (sizes.ts). */
export const loadSpec = z.strictObject({
  l: z.number().int().min(1).max(1400),
  w: z.number().int().min(1).max(1400),
  h: z.number().int().min(1).max(1400),
  upright: z.boolean().describe('Never laid down'),
  top: z.boolean().describe('Something may be put on it'),
});

/** Several identical pieces at once (e.g. 5 roll-ups), each with its own code and label. */
export const createAssetsBody = z.strictObject({
  name: text(80).min(1),
  category: z.enum(ASSET_CATEGORIES),
  quantity: z.number().int().min(1).max(50),
  placeId: objectId.describe('The depot they are stored in'),
  valueCents: z.number().int().min(0).max(100_000_000).optional().describe('Replacement value of one piece, TND cents'),
  note: text(280).optional(),
});

export const updateAssetBody = z
  .strictObject({
    name: text(80).min(1).optional(),
    category: z.enum(ASSET_CATEGORIES).optional(),
    valueCents: z.number().int().min(0).max(100_000_000).nullable().optional().describe('null clears it'),
    note: text(280).optional(),
    load: loadSpec.nullable().optional().describe('Size for loading; null: the category\'s'),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: 'nothing to change' });

export const openRepairBody = z.strictObject({ problem: text(280).min(1).describe('What is wrong'), repairer: text(80).optional() });

export const updateRepairBody = z
  .strictObject({
    repairer: text(80).optional(),
    costCents: z.number().int().min(0).max(100_000_000).nullable().optional().describe('What the repair costs, TND cents'),
    note: text(280).optional(),
    action: z.enum(['send', 'done', 'scrap']).optional().describe('send: the piece goes to maintenance; done: repaired, back to `depotId`; scrap: beyond repair, retired'),
    depotId: objectId.optional().describe('Where a repaired piece goes back to'),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), { message: 'nothing to change' })
  .refine((b) => b.action !== 'done' || b.depotId, { path: ['depotId'], message: 'is required when the repair is done' });

export const retireBody = z.strictObject({ note: text(280).optional().describe('Why: sold, scrapped, lost for good...') });

export const listAssetsQuery = z.strictObject({
  retired: z.enum(['1']).optional().describe('1: only pieces retired from the fleet'),
  status: z.enum(ASSET_STATUSES).optional(),
  category: z.enum(ASSET_CATEGORIES).optional(),
  placeId: objectId.optional(),
  q: text(80).optional().describe('Name or code contains'),
  sort: z.enum(ASSET_SORTS).optional().describe('recent (default), name, code, category or value (highest first)'),
});

export const destination = z
  .strictObject({ status: z.enum(ASSET_STATUSES), placeId: objectId.optional() })
  .refine((d) => !(PLACE_FOR_STATUS[d.status] && !d.placeId), { path: ['placeId'], message: 'is required for this status' })
  .refine((d) => !(d.placeId && (d.status === 'maintenance' || d.status === 'lost')), { path: ['placeId'], message: 'must be empty for this status' });

/** One scan session ("these 8 pieces go to site X"). Codes from another brand come back as notFound. */
export const batchId = z.string().uuid();

export const moveAssetsBody = z.strictObject({
  batchId: batchId.optional().describe('Chosen by the client (a scan session); sending the same one again changes nothing'),
  codes: z.array(code).min(1).max(100),
  to: destination,
  note: text(280).optional(),
  gps: gps.optional(),
});

export const batchParams = z.strictObject({ batchId });

export const conditionBody = z.strictObject({
  condition: z.enum(ASSET_CONDITIONS),
  note: text(280).optional(),
  gps: gps.optional(),
  batchId: batchId.optional().describe('Chosen by the client (a report made offline); sending the same one again changes nothing'),
});

// ---- Address search (OpenStreetMap Nominatim, through our server) ----

export const geocodeQuery = z.strictObject({
  q: text(120).min(3),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
}).refine((v) => (v.lat === undefined) === (v.lng === undefined), { message: 'lat and lng go together' });

export const reverseQuery = z.strictObject({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) });

export const addressResponse = z.object({
  label: z.string().describe('One line, as shown in the results list'),
  address: z.string(),
  city: z.string(),
  location: z.object({ lat: z.number(), lng: z.number() }),
});
export type FoundAddress = z.infer<typeof addressResponse>;

// ---- Responses (documentation only). Keep in sync with the mappers in assets.ts. ----

export const placeResponse = z.object({
  id: z.string(),
  kind: z.enum(PLACE_KINDS),
  name: z.string(),
  address: z.string(),
  city: z.string(),
  location: z.object({ lat: z.number(), lng: z.number() }).nullable(),
  archived: z.boolean(),
  assets: z.number().describe('Pieces currently there'),
  countPath: z.string().nullable().describe("A site: the page of its count QR (lot 5), no account needed"),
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
  load: loadSpec.nullable().describe('Its own size for loading; null: its category\'s'),
  inRepair: z.boolean().describe('An open repair file: it cannot be picked for an order'),
  retiredAt: z.string().nullable(),
  updatedAt: z.string(),
});

export const assetEventResponse = z.object({
  id: z.string(),
  type: z.enum(['created', 'moved', 'condition', 'retired', 'undone']),
  from: z.object({ status: z.enum(ASSET_STATUSES), place: placeRef }).nullable(),
  to: z.object({ status: z.enum(ASSET_STATUSES), place: placeRef }).nullable(),
  condition: z.enum(ASSET_CONDITIONS).nullable(),
  note: z.string(),
  gps: z.object({ lat: z.number(), lng: z.number(), accuracy: z.number().nullable() }).nullable(),
  by: z.string().describe('Name of who did it'),
  at: z.string(),
});

export const repairResponse = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  category: z.enum(ASSET_CATEGORIES),
  status: z.enum(REPAIR_STATUSES),
  problem: z.string(),
  photoId: z.string().nullable(),
  repairer: z.string(),
  costCents: z.number().nullable(),
  note: z.string(),
  orderId: z.string().nullable().describe('The return it came from, if any'),
  openedAt: z.string(),
  closedAt: z.string().nullable(),
});

export const passportResponse = z.object({ asset: assetResponse, events: z.array(assetEventResponse), repairs: z.array(repairResponse) });
export const snapshotResponse = z.object({
  at: z.string(),
  user: z.object({ name: z.string() }),
  assets: z.array(assetResponse).describe('Every piece, retired ones too'),
  places: z.array(placeResponse).describe('Every place, archived ones too'),
  history: z.record(z.string(), z.array(assetEventResponse)).describe("Each piece's history by code, newest first"),
});
export const movesResponse = z.object({
  batchId: z.string(),
  moved: z.array(assetResponse),
  notFound: z.array(z.string()).describe("Codes that are not the caller's"),
  retired: z.array(z.string()).describe('Codes of pieces retired from the fleet, left where they are'),
  alreadyApplied: z.boolean().describe('This batchId was already saved: nothing was moved again'),
});
export const undoResponse = z.object({ reverted: z.array(assetResponse), skipped: z.array(z.string()).describe('Codes moved again since, left as they are') });

export type Place = z.infer<typeof placeResponse>;
export type Asset = z.infer<typeof assetResponse>;
export type Repair = z.infer<typeof repairResponse>;
export type AssetEventView = z.infer<typeof assetEventResponse>;
export type Passport = z.infer<typeof passportResponse>;
export type Snapshot = z.infer<typeof snapshotResponse>;
