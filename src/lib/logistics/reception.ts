import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { aiAvailable, assessDamage, readDeliveryNote } from '../ai/gemini';
import { Asset as AssetModel } from '@/models/Asset';
import { LogisticsOrder, type LogisticsOrderDoc } from '@/models/LogisticsOrder';
import { LogisticsPhoto } from '@/models/LogisticsPhoto';
import { LogisticsPlace } from '@/models/LogisticsPlace';
import { LogisticsTour } from '@/models/LogisticsTour';
import { moveAssets, NOT_FOUND, scopeFor, setCondition } from './assets';
import type { DeliveryNote, PhotoKind, ReceptionView } from './delivery-schemas';
import { matchNote, noteNumber } from './note-match';
import { placeBrief, toOrders } from './orders';
import { openRepair } from './repairs';
import { outBatch, saveMoves } from './supplies';
import { asCompany } from './tours';
import { linkId, verifyLink } from './tokens';

/**
 * Lot 4: reception on site, from the QR of the delivery note (`/reception/<token>`, no account). The person sees what
 * should arrive, scans each piece, photographs the stand, a damaged piece or the paper note (the AI can read its lines),
 * and confirms. Checked pieces are on site; missing, extra and damaged ones become incidents the brand sees. The same page
 * checks a return at the depot (lot 6): the pieces are back in the depot, and a damaged one opens a repair file.
 */

const OPEN = ['ready', 'in_transit', 'delivered', 'delivered_issues'];
/** A piece that already has a repair file open keeps that one. */
const alreadyOpen = (e: unknown) => { if (!(e instanceof HttpError && e.code === 'REPAIR_OPEN')) throw e; };
const MAX_PHOTO_BYTES = 600 * 1024;
const MAX_PHOTOS = 40;

/** The order a reception link opens, or 404 (bad link, cancelled or not yet ready order). */
async function orderFromLink(token: string) {
  const order = await LogisticsOrder.findById(linkId(token)).lean();
  if (!order || !verifyLink('reception', token) || !OPEN.includes(order.status)) throw NOT_FOUND();
  return order;
}

async function view(order: LogisticsOrderDoc): Promise<ReceptionView> {
  const [[full], site] = await Promise.all([toOrders([order]), LogisticsPlace.findById(order.siteId).lean()]);
  return {
    kind: order.kind ?? 'delivery',
    number: order.number,
    status: order.status,
    site: site ? placeBrief(site) : full.site,
    from: full.from,
    to: full.to,
    expected: full.picked.map((a) => ({ code: a.code, name: a.name, category: a.category, condition: a.condition, status: a.status })),
    supplies: full.supplies,
    reception: full.reception,
    ai: aiAvailable(),
  };
}

export const receptionView = async (token: string) => view(await orderFromLink(token));

/** A stored photo's bytes: read back with `lean()`, MongoDB hands a BSON Binary, not a Buffer. */
const bytesOf = (data: unknown) => (Buffer.isBuffer(data) ? data : Buffer.from((data as { buffer: Uint8Array }).buffer));

/** The image type the bytes really are (never trust the declared one). */
function sniff(b: Buffer) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}

export async function addPhoto(token: string, b: { kind: PhotoKind; contentType: string; data: string }) {
  const order = await orderFromLink(token);
  const data = Buffer.from(b.data, 'base64');
  if (data.length > MAX_PHOTO_BYTES) throw new HttpError(413, 'Photo too large', 'PHOTO_TOO_LARGE');
  const type = sniff(data);
  if (!type || type !== b.contentType) throw new HttpError(400, 'data: not a JPEG, PNG or WebP image');
  if ((await LogisticsPhoto.countDocuments({ orderId: order._id })) >= MAX_PHOTOS) throw new HttpError(409, 'Too many photos for one delivery', 'TOO_MANY_PHOTOS');
  const photo = await LogisticsPhoto.create({ companyId: order.companyId, orderId: order._id, kind: b.kind, contentType: type, data });
  return { id: String(photo._id) };
}

/** The AI reads the paper delivery note (a photo already sent) and lines it up with the order. The person confirms. */
export async function readNote(token: string, photoId: string): Promise<DeliveryNote> {
  const order = await orderFromLink(token);
  const photo = await LogisticsPhoto.findOne({ _id: photoId, orderId: order._id, kind: 'delivery_note' }).lean();
  if (!photo) throw NOT_FOUND();
  const note = await readDeliveryNote(bytesOf(photo.data), photo.contentType);
  audit('logistics.note_read', { orderId: String(order._id), model: note.model, lines: note.lines.length });
  return { number: noteNumber(note.number, order.number), date: note.date, supplier: note.supplier, lines: matchNote(note.lines, order.lines), model: note.model };
}

/** The AI looks at a photo of a damaged piece and proposes its condition. The person decides. */
export async function assessPhoto(token: string, photoId: string) {
  const order = await orderFromLink(token);
  const photo = await LogisticsPhoto.findOne({ _id: photoId, orderId: order._id, kind: 'damage' }).lean();
  if (!photo) throw NOT_FOUND();
  const out = await assessDamage(bytesOf(photo.data), photo.contentType);
  audit('logistics.damage_assessed', { orderId: String(order._id), model: out.model, condition: out.condition });
  return { condition: out.condition, summary: out.summary.slice(0, 280), model: out.model };
}

/** A photo for the brand's own pages. */
export async function photoFor(company: Principal, id: string) {
  const photo = await LogisticsPhoto.findOne({ $and: [scopeFor(company), { _id: id }] }).lean();
  if (!photo) throw NOT_FOUND();
  return { contentType: photo.contentType, data: bytesOf(photo.data) };
}

export async function confirmReception(
  token: string,
  b: {
    batchId: string; checked: string[]; extra: string[]; damaged: { code: string; note?: string; photoId?: string }[]; photoIds: string[];
    supplies?: { supplyId: string; counted: number }[]; gps?: { lat: number; lng: number; accuracy?: number }; by?: string; note?: string;
  },
) {
  const order = await orderFromLink(token);
  // Sent again (offline queue, flaky network): already saved, nothing changes.
  if (order.reception?.batchId === b.batchId) return view(order);
  if (order.reception) throw new HttpError(409, 'This delivery was already received', 'ALREADY_RECEIVED');

  const company = asCompany(order.companyId);
  const expected = await AssetModel.find({ _id: { $in: order.picked } }).lean();
  const expectedCodes = new Set(expected.map((a) => a.code));
  const checked = [...new Set(b.checked)].filter((c) => expectedCodes.has(c));
  const missing = expected.filter((a) => !checked.includes(a.code));
  const extraCodes = [...new Set(b.extra)].filter((c) => !expectedCodes.has(c));
  const damaged = b.damaged.filter((d) => expectedCodes.has(d.code));
  const photos = new Set((await LogisticsPhoto.find({ orderId: order._id, _id: { $in: [...b.photoIds, ...damaged.flatMap((d) => d.photoId ?? [])] } }, { _id: 1 }).lean()).map((p) => String(p._id)));
  const isReturn = order.kind === 'return';
  const who = b.by?.trim() || (isReturn ? 'dépôt' : 'sur place');
  const extraNames = new Map((await AssetModel.find({ $and: [scopeFor(company), { code: { $in: extraCodes } }] }, { code: 1, name: 1 }).lean()).map((a) => [a.code, a.name]));

  // Pieces that arrived are on site now (back in the depot, for a return); damaged ones get their condition. Missing ones
  // stay where they were recorded, for the brand to look for or declare lost.
  const to = isReturn ? { status: 'depot' as const, placeId: String(order.depotId) } : { status: 'site' as const, placeId: String(order.siteId) };
  if (checked.length) await moveAssets(company, { batchId: `rcv:${b.batchId}`, codes: checked, to, note: `${isReturn ? 'Rentré au dépôt' : 'Reçu'} à ${order.number} par ${who}`, ...(b.gps && { gps: b.gps }) });
  for (const d of damaged) {
    await setCondition(company, d.code, { condition: 'damaged', note: d.note ?? `Abîmé à la réception de ${order.number}`, ...(b.gps && { gps: b.gps }), batchId: `rcv:${b.batchId}:${d.code}` });
    if (isReturn) await openRepair(company, d.code, { problem: d.note || `Abîmé au retour ${order.number}`, orderId: String(order._id), ...(d.photoId && photos.has(d.photoId) && { photoId: d.photoId }) }).catch(alreadyOpen);
  }

  // Consumables (lot 5): what was counted enters the stock where it arrived. What was sent leaves where it came from (the
  // depot at the run's start, already done then; the site for a return), once. Fewer or more are incidents, with how many.
  const counted = new Map((b.supplies ?? []).map((s) => [s.supplyId, s.counted]));
  const supplies = (order.supplies ?? []).map((s) => ({ ...s, received: counted.get(String(s.consumableId)) ?? 0 }));
  const names = new Map((await toOrders([order]))[0].supplies.map((s) => [s.id, s.name]));
  const here = isReturn ? order.depotId : order.siteId;
  await saveMoves(order.companyId, supplies.flatMap((s) => [
    { consumableId: s.consumableId, placeId: isReturn ? order.siteId : order.depotId, type: 'out' as const, quantity: s.prepared, batchId: outBatch(order._id, s.consumableId), by: who, orderId: order._id },
    { consumableId: s.consumableId, placeId: here, type: 'received' as const, quantity: s.received, batchId: `rcv:${b.batchId}:${s.consumableId}`, by: who, orderId: order._id },
  ]).filter((m) => m.quantity > 0));

  const now = new Date();
  const incidents = [
    ...missing.map((a) => ({ type: 'missing' as const, code: a.code, name: a.name, note: '', photoId: null, at: now })),
    ...extraCodes.map((c) => ({ type: 'extra' as const, code: c, name: extraNames.get(c) ?? '', note: '', photoId: null, at: now })),
    ...damaged.map((d) => ({
      type: 'damaged' as const, code: d.code, name: expected.find((a) => a.code === d.code)?.name ?? '', note: d.note ?? '',
      photoId: d.photoId && photos.has(d.photoId) ? new Types.ObjectId(d.photoId) : null, at: now,
    })),
    ...supplies.filter((s) => s.received !== s.prepared).map((s) => ({
      type: s.received < s.prepared ? ('missing' as const) : ('extra' as const), code: '', name: names.get(String(s.consumableId)) ?? '', note: '', photoId: null, at: now,
      consumableId: s.consumableId, quantity: Math.abs(s.prepared - s.received),
    })),
  ];
  await LogisticsOrder.updateOne({ _id: order._id }, {
    $set: {
      status: incidents.length ? 'delivered_issues' : 'delivered',
      supplies,
      reception: {
        batchId: b.batchId, at: now, by: who, checked, missing: missing.map((a) => a.code), extra: extraCodes, damaged: damaged.map((d) => d.code),
        photoIds: b.photoIds.filter((p) => photos.has(p)).map((p) => new Types.ObjectId(p)), gps: b.gps ?? null, note: b.note ?? '',
      },
      incidents,
    },
  });
  if (order.tourId) await LogisticsTour.updateOne({ _id: order.tourId, stops: { $elemMatch: { orderId: order._id, arrivedAt: null } } }, { $set: { 'stops.$.arrivedAt': now } });
  audit('logistics.order_received', { orderId: String(order._id), checked: checked.length, incidents: incidents.length });
  return view((await LogisticsOrder.findById(order._id).lean())!);
}
