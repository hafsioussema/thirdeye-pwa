import { z } from 'zod';
import { SUPPLY_KINDS, supplyMoveResponse, supplyResponse } from './supply-schemas';
import { ASSET_CATEGORIES, ASSET_CONDITIONS, ASSET_STATUSES, PLACE_KINDS, assetResponse, batchId, code, gps, loadSpec, objectId, repairResponse, snapshotResponse, text } from './schemas';

// Lot 2 (orders and delivery runs), lot 4 (reception on site) and lot 6 (returns). No server-only imports: client
// components read these.

/** A return (lot 6) is an order going back: from its site to the depot, on a run of its own, checked at the depot. */
export const ORDER_KINDS = ['delivery', 'return'] as const;
export type OrderKind = (typeof ORDER_KINDS)[number];
export const ORDER_STATUSES = ['draft', 'confirmed', 'preparing', 'ready', 'in_transit', 'delivered', 'delivered_issues', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
/** An order in one of these holds its picked pieces: no other order can take them. */
export const ACTIVE_ORDER: readonly OrderStatus[] = ['confirmed', 'preparing', 'ready', 'in_transit'];
export const TOUR_STATUSES = ['planned', 'started', 'done'] as const;
export type TourStatus = (typeof TOUR_STATUSES)[number];
export const PHOTO_KINDS = ['stand', 'delivery_note', 'damage'] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];
export const INCIDENT_TYPES = ['missing', 'extra', 'damaged'] as const;
export type IncidentType = (typeof INCIDENT_TYPES)[number];
export const PICK_REFUSALS = ['not_found', 'retired', 'in_repair', 'wrong_place', 'taken', 'not_needed'] as const;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date (YYYY-MM-DD)');
/** A Tunisian phone number: 8 digits (spaces allowed), or empty to clear it. */
const phone = z.string().transform((s) => s.replace(/\s/g, '')).pipe(z.string().regex(/^(\d{8})?$/, 'must be 8 digits'));
const lines = z
  .array(z.strictObject({ category: z.enum(ASSET_CATEGORIES), quantity: z.number().int().min(1).max(200) }))
  .max(ASSET_CATEGORIES.length)
  .refine((l) => new Set(l.map((x) => x.category)).size === l.length, { message: 'one line per category' });
/** Consumables (lot 5): a quantity per product. */
const supplyLines = z
  .array(z.strictObject({ supplyId: objectId, quantity: z.number().int().min(1).max(100_000) }))
  .max(50)
  .refine((l) => new Set(l.map((x) => x.supplyId)).size === l.length, { message: 'one line per product' });
const somethingAsked = (b: { lines?: unknown[]; supplies?: unknown[] }) => (b.lines?.length ?? 0) + (b.supplies?.length ?? 0) > 0;

// ---- Orders ----

export const createOrderBody = z
  .strictObject({
    siteId: objectId.describe('The site the equipment goes to'),
    depotId: objectId.describe('The depot it is prepared in'),
    from: day.describe('First day on site'),
    to: day.describe('Last day on site'),
    lines: lines.describe('What is needed: a quantity per category, the pieces are chosen by scanning them'),
    supplies: supplyLines.optional().describe('Consumables (lot 5): a quantity per product'),
    campaignId: objectId.optional().describe("One of the brand's campaigns: the order's costs go to its budget"),
    note: text(280).optional(),
  })
  .refine((b) => b.from <= b.to, { message: 'to: must not be before from', path: ['to'] })
  .refine(somethingAsked, { message: 'lines: ask for at least one piece or one consumable', path: ['lines'] });

export const updateOrderBody = z
  .strictObject({
    siteId: objectId.optional(),
    depotId: objectId.optional(),
    from: day.optional(),
    to: day.optional(),
    lines: lines.optional(),
    supplies: supplyLines.optional(),
    campaignId: objectId.nullable().optional().describe('null: not tied to a campaign any more'),
    note: text(280).optional(),
    status: z.enum(['confirmed', 'cancelled']).optional().describe('confirmed: a draft goes to preparation; cancelled: releases the picked pieces'),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'nothing to change' });

export const createReturnBody = z.strictObject({
  date: day.describe('The day it should be picked up'),
  depotId: objectId.optional().describe('Where it comes back to; default: the depot it left from'),
  codes: z.array(code).min(1).max(200).optional().describe('Only these pieces; default: every piece still on site'),
});

export const prepareSuppliesBody = z.strictObject({
  prepared: z.array(z.strictObject({ supplyId: objectId, quantity: z.number().int().min(0).max(100_000) })).min(1).max(50)
    .describe('How many of each product are set aside now (not added: the same call twice changes nothing)'),
});

export const listOrdersQuery = z.strictObject({ status: z.enum(ORDER_STATUSES).optional() });

export const pickBody = z.strictObject({
  codes: z.array(code).min(1).max(200),
  batchId: batchId.describe('Chosen by the scanner; sending the same one again changes nothing'),
  remove: z.boolean().optional().describe('true: put these pieces back (not part of the order any more)'),
  here: z.boolean().optional().describe('true: the pieces are physically in the depot although recorded elsewhere: move them there first, then pick them'),
});

// ---- Tours ----

/** The van's load space in cm (lot 3): a model of the catalogue (vehicles.ts), or one typed in with its size. */
export const cargoBody = z.strictObject({
  model: text(80).nullable().describe('A catalogue id (vehicles.ts) or the model as typed; null: size only'),
  l: z.number().int().min(50).max(1400),
  w: z.number().int().min(50).max(300),
  h: z.number().int().min(50).max(400),
});

export const createTourBody = z.strictObject({
  date: day,
  depotId: objectId,
  vehicle: text(60).min(1),
  driverName: text(80).min(1),
  driverPhone: phone.optional(),
  cargo: cargoBody.optional().describe('The van, for the load plan'),
  orderIds: z.array(objectId).min(1).max(30).describe('Ready orders prepared in this depot; their stops are ordered to drive the least'),
});

export const updateTourBody = z
  .strictObject({
    vehicle: text(60).min(1).optional(),
    driverName: text(80).min(1).optional(),
    driverPhone: phone.optional(),
    cargo: cargoBody.nullable().optional().describe('The van, for the load plan; null: none chosen'),
    costCents: z.number().int().min(0).max(100_000_000).nullable().optional().describe('Transport cost in TND cents, shared between its orders'),
    orderIds: z.array(objectId).min(1).max(30).optional().describe('The stops in a new order (the same orders)'),
    action: z.enum(['optimize', 'start', 'finish']).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'nothing to change' });

// ---- Links without an account (driver, reception) ----

/** `<24-hex id>.<signature>`: see tokens.ts. */
export const tokenParams = z.strictObject({ token: z.string().regex(/^[a-f\d]{24}\.[\w-]{32}$/i, 'not a valid link') });
export const driverStopParams = z.strictObject({ token: tokenParams.shape.token, orderId: objectId });

export const positionBody = gps.extend({
  heading: z.number().min(0).max(360).optional().describe('Compass heading in degrees, when the phone gives it'),
  speed: z.number().min(0).max(100).optional().describe('Speed in m/s, when the phone gives it'),
});
export const pathQuery = z.strictObject({ lat: z.coerce.number().min(-90).max(90).optional(), lng: z.coerce.number().min(-180).max(180).optional() })
  .refine((q) => (q.lat === undefined) === (q.lng === undefined), { message: 'lat and lng go together' });

export const photoBody = z.strictObject({
  kind: z.enum(PHOTO_KINDS),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  data: z.string().max(820_000).describe('Base64, at most 600 KB once decoded (the phone shrinks the photo first)'),
});

export const deliveryNoteBody = z.strictObject({ photoId: objectId.describe('A delivery_note photo sent to this reception') });

export const confirmReceptionBody = z.strictObject({
  batchId: batchId.describe('Chosen by the phone; a reception sent again (offline queue) is saved once'),
  checked: z.array(code).max(200).describe('Expected pieces scanned on arrival'),
  extra: z.array(code).max(50).default([]).describe('Codes scanned that were not expected'),
  damaged: z.array(z.strictObject({ code, note: text(280).optional(), photoId: objectId.optional() })).max(200).default([]),
  photoIds: z.array(objectId).max(20).default([]),
  supplies: z.array(z.strictObject({ supplyId: objectId, counted: z.number().int().min(0).max(100_000) })).max(50).default([])
    .describe('Consumables counted on arrival; one not listed counts as none arrived'),
  gps: gps.optional(),
  by: text(80).optional().describe('Who received it (name)'),
  note: text(280).optional(),
});

// ---- Responses (documentation only) ----

const placeBrief = z.object({ id: z.string(), name: z.string(), kind: z.enum(PLACE_KINDS), address: z.string(), city: z.string(), location: z.object({ lat: z.number(), lng: z.number() }).nullable() });

export const incidentResponse = z.object({
  type: z.enum(INCIDENT_TYPES), code: z.string(), name: z.string(), note: z.string(), photoId: z.string().nullable(), at: z.string(),
  supplyId: z.string().nullable().describe('A consumable: its product (no code)'), quantity: z.number().nullable().describe('A consumable: how many are missing or extra'),
});
const orderSupply = z.object({
  id: z.string(), name: z.string(), kind: z.enum(SUPPLY_KINDS), ean: z.string().nullable(),
  quantity: z.number(), prepared: z.number().describe('Set aside in the depot'), received: z.number().nullable().describe('Counted on arrival'),
});

export const receptionResponse = z.object({
  at: z.string(),
  by: z.string(),
  checked: z.array(z.string()),
  missing: z.array(z.string()),
  extra: z.array(z.string()),
  damaged: z.array(z.string()),
  photoIds: z.array(z.string()),
  gps: z.object({ lat: z.number(), lng: z.number(), accuracy: z.number().nullable() }).nullable(),
  note: z.string(),
});

export const orderResponse = z.object({
  id: z.string(),
  kind: z.enum(ORDER_KINDS),
  returnOf: z.string().nullable().describe('A return: the delivery it brings back'),
  campaignId: z.string().nullable().describe("The brand's campaign it serves, if any"),
  number: z.string().describe('Printed on the delivery note'),
  status: z.enum(ORDER_STATUSES),
  site: placeBrief,
  depot: placeBrief,
  from: z.string(),
  to: z.string(),
  note: z.string(),
  lines: z.array(z.object({ category: z.enum(ASSET_CATEGORIES), quantity: z.number(), picked: z.number() })),
  supplies: z.array(orderSupply).describe('Consumables (lot 5)'),
  picked: z.array(assetResponse),
  tour: z.object({ id: z.string(), date: z.string(), status: z.enum(TOUR_STATUSES) }).nullable(),
  receptionPath: z.string().nullable().describe('The link of the QR on the delivery note (once the order is ready)'),
  reception: receptionResponse.nullable(),
  incidents: z.array(incidentResponse),
  costCents: z.number().nullable(),
  createdAt: z.string(),
});

export const pickResponse = z.object({
  order: orderResponse,
  picked: z.array(z.string()),
  removed: z.array(z.string()),
  refused: z.array(z.object({
    code: z.string(),
    reason: z.enum(PICK_REFUSALS),
    status: z.enum(ASSET_STATUSES).optional().describe('wrong_place: where the piece is recorded'),
    place: z.string().optional().describe('wrong_place: the name of that place, if any'),
  })),
  alreadyApplied: z.boolean(),
});

const stopResponse = z.object({
  orderId: z.string(),
  number: z.string(),
  seq: z.number(),
  status: z.enum(ORDER_STATUSES),
  site: placeBrief,
  pieces: z.number(),
  arrivedAt: z.string().nullable(),
  eta: z.string().nullable().describe('Estimated arrival, from the last driver position'),
});

export const tourResponse = z.object({
  id: z.string(),
  kind: z.enum(ORDER_KINDS),
  date: z.string(),
  status: z.enum(TOUR_STATUSES),
  depot: placeBrief,
  vehicle: z.string(),
  cargo: z.object({ model: z.string().nullable(), l: z.number(), w: z.number(), h: z.number() }).nullable(),
  driverName: z.string(),
  driverPhone: z.string(),
  stops: z.array(stopResponse),
  unpinned: z.array(z.string()).describe('Stops without a pin on the map: placed last'),
  distanceKm: z.number(),
  position: z.object({ lat: z.number(), lng: z.number(), accuracy: z.number().nullable(), heading: z.number().nullable(), speed: z.number().nullable(), at: z.string() }).nullable(),
  costCents: z.number().nullable(),
});

export const linkResponse = z.object({ path: z.string().describe('Give this to the driver; a new link stops the previous one') });

export const driverTourResponse = tourResponse.omit({ costCents: true, driverPhone: true }).extend({
  stops: z.array(stopResponse.extend({ receptionPath: z.string().nullable() })),
});

export const receptionViewResponse = z.object({
  kind: z.enum(ORDER_KINDS),
  number: z.string(),
  status: z.enum(ORDER_STATUSES),
  site: placeBrief,
  from: z.string(),
  to: z.string(),
  expected: z.array(z.object({ code: z.string(), name: z.string(), category: z.enum(ASSET_CATEGORIES), condition: z.enum(ASSET_CONDITIONS), status: z.enum(ASSET_STATUSES) })),
  supplies: z.array(orderSupply).describe('Consumables to count; `prepared` is what left'),
  reception: receptionResponse.nullable(),
  ai: z.boolean().describe('Whether "read the delivery note" is available'),
});

export const photoResponse = z.object({ id: z.string() });

export const damageBody = z.strictObject({ photoId: objectId });
export const damageResponse = z.object({
  condition: z.enum(ASSET_CONDITIONS).describe('What the AI proposes; the person decides'),
  summary: z.string(),
  model: z.string().describe('The model that looked at it'),
});

export const deliveryNoteResponse = z.object({
  number: z.string(),
  date: z.string(),
  supplier: z.string(),
  lines: z.array(z.object({ designation: z.string(), quantity: z.number(), reference: z.string(), category: z.enum(ASSET_CATEGORIES).nullable(), expected: z.number() })),
  model: z.string().describe('The model that read it'),
});

export const roadResponse = z.object({
  coordinates: z.array(z.tuple([z.number(), z.number()])).describe('[lng, lat] along the roads (a straight line without the router)'),
  distanceM: z.number(),
  durationS: z.number(),
  steps: z.array(z.object({ type: z.string(), modifier: z.string().nullable(), exit: z.number().nullable(), name: z.string(), distanceM: z.number(), location: z.object({ lat: z.number(), lng: z.number() }) })),
  byRoad: z.boolean().describe('false: the router did not answer, this is a straight line'),
});
export const driverPathResponse = z.object({
  road: roadResponse.nullable(),
  stop: z.object({ orderId: z.string(), number: z.string(), name: z.string(), location: z.object({ lat: z.number(), lng: z.number() }).nullable() }).nullable().describe('The next stop not delivered yet'),
});
export const tourPathResponse = z.object({ full: roadResponse.nullable().describe('Depot then every stop'), remaining: roadResponse.nullable().describe('From the last position to the next stop, while on the road') });

/** The copy kept on the phone for offline use: the pieces, places and histories, plus the orders, runs, repairs and consumables. */
export const fullSnapshotResponse = snapshotResponse.extend({
  orders: z.array(orderResponse), tours: z.array(tourResponse), repairs: z.array(repairResponse),
  supplies: z.array(supplyResponse), supplyMoves: z.array(supplyMoveResponse).describe('The last 90 days, oldest first'),
});
export type FullSnapshot = z.infer<typeof fullSnapshotResponse>;

/** What the load plan needs (lot 3): the van and each piece with its stop and size; the plan itself is made on the phone. */
export const loadResponse = z.object({
  kind: z.enum(ORDER_KINDS).describe('A return is loaded the other way round: the first pick-up at the back'),
  cargo: tourResponse.shape.cargo,
  items: z.array(z.object({ code: z.string(), name: z.string(), category: z.enum(ASSET_CATEGORIES), stop: z.number().describe('Its stop\'s seq'), load: loadSpec })),
});
export type LoadInput = z.infer<typeof loadResponse>;

export const vehicleLookupBody = z.strictObject({ model: text(80).min(2).describe('Make and model as typed, e.g. "Peugeot Boxer L3H2"') });
export const vehicleLookupResponse = z.object({
  l: z.number(), w: z.number(), h: z.number(),
  note: z.string().describe('What the size stands for, as the model said it'),
  model: z.string().describe('The AI model that proposed it'),
});

export type Road = z.infer<typeof roadResponse>;
export type DriverPath = z.infer<typeof driverPathResponse>;
export type TourPath = z.infer<typeof tourPathResponse>;
export type Order = z.infer<typeof orderResponse>;
export type Tour = z.infer<typeof tourResponse>;
export type DriverTour = z.infer<typeof driverTourResponse>;
export type ReceptionView = z.infer<typeof receptionViewResponse>;
export type DeliveryNote = z.infer<typeof deliveryNoteResponse>;
