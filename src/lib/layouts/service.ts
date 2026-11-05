import { Types } from 'mongoose';
import type { Principal } from '@/lib/auth/principal';
import { audit } from '@/lib/auth/audit';
import { HttpError } from '@/lib/http/errors';
import { Store } from '@/models/Store';
import { StoreLayoutModel } from '@/models/StoreLayout';
import { PromotionSpace } from '@/models/PromotionSpace';
import { Booking } from '@/models/Booking';
import { SpaceOffer, toPublicSpaceOffer } from '@/models/SpaceOffer';
import type { FloorPlan } from '@/lib/spaces/floor-plan';
import { fromFloorPlan, layoutSchema, type StoreLayout, type LayoutEnvelope } from './schema';
import { layoutWarnings, placementSignature, publicLayout } from './geometry';
import { areaMatches } from './checklist';

async function ownStore(user: Principal) {
  if (user.role !== 'HYPERMARKET') throw new HttpError(403, 'Accès réservé au magasin');
  const store = await Store.findOne({ ownerId: new Types.ObjectId(user.id) });
  if (!store) throw new HttpError(404, 'Magasin introuvable');
  return store;
}
function validateBlueprint(layout: StoreLayout) {
  if (!layout.blueprint) return;
  if (layout.blueprint.sourceSvg && (!/^\s*(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(layout.blueprint.sourceSvg) || /<\s*(script|foreignObject|image|use|iframe)|<!DOCTYPE|<!ENTITY|\son[a-z]+\s*=/i.test(layout.blueprint.sourceSvg))) throw new HttpError(400, 'Document SVG invalide');
  if (layout.blueprint.sourcePdf) {
    const pdf = Buffer.from(layout.blueprint.sourcePdf.split(',')[1], 'base64');
    if (pdf.length > 3_000_000 || pdf.toString('ascii', 0, 5) !== '%PDF-') throw new HttpError(400, 'Document PDF invalide');
  }
  const [header, encoded] = layout.blueprint.data.split(',');
  const bytes = Buffer.from(encoded, 'base64');
  const valid = header.includes('/png') ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : header.includes('/jpeg') ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (!valid || bytes.length > 3_000_000) throw new HttpError(400, 'Image invalide ou trop volumineuse');
}
async function validateLinks(storeId: Types.ObjectId, layout: StoreLayout) {
  const links = layout.objects.flatMap(o => o.linkedSpaceId ? [new Types.ObjectId(o.linkedSpaceId)] : []);
  if (!links.length) return;
  const count = await PromotionSpace.countDocuments({ $and: [{ storeId }, { _id: { $in: links } }] });
  if (count !== links.length) throw new HttpError(400, 'Un espace lié ne fait pas partie de votre magasin');
}
async function protectedSpaces(storeId: Types.ObjectId) {
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  return Booking.distinct('spaceId', { storeId, status: { $in: ['PENDING', 'COUNTER_OFFER', 'ACCEPTED'] }, endsAt: { $gte: today } });
}
export async function readLayout(user: Principal): Promise<LayoutEnvelope> {
  const store = await ownStore(user);
  const [record, reserved] = await Promise.all([StoreLayoutModel.findOne({ storeId: store._id }), protectedSpaces(store._id)]);
  const protectedSpaceIds = reserved.map(String);
  return record ? { revision: record.revision, draft: layoutSchema.parse(record.draft), published: record.published ? layoutSchema.parse(record.published) : null, protectedSpaceIds }
    : { revision: 0, draft: fromFloorPlan(store.floorPlan as FloorPlan | undefined), published: null, protectedSpaceIds };
}
export async function saveLayout(user: Principal, revision: number, input: StoreLayout) {
  const store = await ownStore(user);
  const layout = layoutSchema.parse(input);
  validateBlueprint(layout);
  await validateLinks(store._id, layout);
  let record;
  if (revision === 0) {
    try { record = await StoreLayoutModel.create({ storeId: store._id, revision: 1, draft: layout, published: null }); }
    catch (err) { if ((err as { code?: number }).code === 11000) throw new HttpError(409, 'Le plan a changé. Rechargez avant de continuer.'); throw err; }
  } else {
    record = await StoreLayoutModel.findOneAndUpdate({ storeId: store._id, revision }, { $set: { draft: layout }, $inc: { revision: 1 } }, { returnDocument: 'after' });
  }
  if (!record) throw new HttpError(409, 'Le plan a changé. Rechargez avant de continuer.');
  audit('layout.saved', { actorId: user.id, storeId: String(store._id), revision: record.revision });
  return { revision: record.revision, draft: record.draft, published: record.published };
}
export async function publishLayout(user: Principal, revision: number) {
  const store = await ownStore(user);
  const record = await StoreLayoutModel.findOne({ storeId: store._id, revision });
  if (!record) throw new HttpError(409, 'Le plan a changé. Rechargez avant de continuer.');
  const draft = layoutSchema.parse(record.draft);
  await validateLinks(store._id, draft);
  if (!draft.calibrated || layoutWarnings(draft).length) throw new HttpError(400, 'Confirmez les mesures et corrigez les avertissements avant de publier.');
  const linked = await PromotionSpace.find({ storeId: store._id, _id: { $in: draft.objects.flatMap(o => o.linkedSpaceId ? [new Types.ObjectId(o.linkedSpaceId)] : []) } });
  for (const space of linked) {
    const object = draft.objects.find(o => o.linkedSpaceId === String(space._id))!;
    if (!areaMatches(object, space.surfaceArea)) throw new HttpError(400, 'La surface dessinée doit correspondre à la surface commerciale de chaque espace lié');
  }
  for (const id of await protectedSpaces(store._id)) {
    if (!record.published || placementSignature(record.published, String(id)) !== placementSignature(draft, String(id))) {
      throw new HttpError(409, 'Un espace avec une réservation en cours change de position ou de dimensions. Réconciliez les réservations avant de publier.', 'RESERVED_SPACE_CHANGED');
    }
  }
  const saved = await StoreLayoutModel.findOneAndUpdate({ storeId: store._id, revision }, { $set: { published: draft }, $inc: { revision: 1 } }, { returnDocument: 'after' });
  if (!saved) throw new HttpError(409, 'Le plan a changé. Rechargez avant de continuer.');
  audit('layout.published', { actorId: user.id, storeId: String(store._id), revision: saved.revision });
  return { revision: saved.revision, draft: saved.draft, published: saved.published };
}
export async function readPublishedLayout(storeId: string) {
  const store = await Store.findOne({ _id: new Types.ObjectId(storeId), isActive: true });
  if (!store) throw new HttpError(404, 'Magasin introuvable');
  const record = await StoreLayoutModel.findOne({ storeId: store._id, published: { $ne: null } });
  if (!record?.published) throw new HttpError(404, 'Ce magasin ne possède pas de plan publié');
  const layout = publicLayout(layoutSchema.parse(record.published));
  const ids = layout.objects.flatMap(o => o.linkedSpaceId ? [new Types.ObjectId(o.linkedSpaceId)] : []);
  const spaces = await PromotionSpace.find({ $and: [{ storeId: store._id }, { _id: { $in: ids } }] });
  const offers = await SpaceOffer.find({ $and: [{ storeId: store._id, isPublished: true, archivedAt: null }, { spaceId: { $in: spaces.filter(s => s.status === 'ACTIVE').map(s => s._id) } }] });
  return { name: store.name, storeId: String(store._id), layout, spaces: spaces.map(s => ({ id: String(s._id), name: s.name, surfaceArea: s.surfaceArea, agentCapacity: s.agentCapacity, allowedActivities: s.allowedActivities, equipmentProvided: s.equipmentProvided, status: s.status })), offers: offers.map(toPublicSpaceOffer) };
}
