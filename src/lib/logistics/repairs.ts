import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { Asset as AssetModel } from '@/models/Asset';
import { AssetRepair } from '@/models/AssetRepair';
import { moveAssets, NOT_FOUND, retireAsset, scopeFor, setCondition, toRepairs } from './assets';
import { placeOf } from './orders';
import { OPEN_REPAIR } from './schemas';

/**
 * Lot 6: repair files. One open file per piece: while it is open the piece cannot be picked for an order. Sending it
 * moves the piece to maintenance; repaired, it goes back to a depot in good condition; beyond repair, it is retired.
 * Each step writes its line in the piece's history through the usual moves.
 */

export async function listRepairs(company: Principal) {
  // ponytail: latest 200 files; paging when a brand repairs more.
  return toRepairs(await AssetRepair.find(scopeFor(company)).sort({ openedAt: -1 }).limit(200).lean());
}

export async function openRepair(company: Principal, code: string, b: { problem: string; repairer?: string; orderId?: string; photoId?: string }) {
  const asset = await AssetModel.findOne({ $and: [scopeFor(company), { code, retiredAt: null }] }).lean();
  if (!asset) throw NOT_FOUND();
  if (asset.inRepair) throw new HttpError(409, 'This piece already has an open repair', 'REPAIR_OPEN');
  const repair = await AssetRepair.create({ ...scopeFor(company), assetId: asset._id, problem: b.problem, repairer: b.repairer ?? '', orderId: b.orderId ?? null, photoId: b.photoId ?? null });
  await AssetModel.updateOne({ _id: asset._id }, { $set: { inRepair: true } });
  audit('logistics.repair_opened', { actorId: company.id, assetId: String(asset._id), repairId: String(repair._id) });
  return (await toRepairs([repair.toObject()]))[0];
}

export async function updateRepair(
  company: Principal,
  id: string,
  b: { repairer?: string; costCents?: number | null; note?: string; action?: 'send' | 'done' | 'scrap'; depotId?: string },
) {
  const repair = await AssetRepair.findOne({ $and: [scopeFor(company), { _id: id }] }).lean();
  if (!repair) throw NOT_FOUND();
  if (!OPEN_REPAIR.includes(repair.status)) throw new HttpError(409, 'This repair is closed', 'REPAIR_CLOSED');
  const asset = await AssetModel.findById(repair.assetId).lean();
  if (!asset) throw NOT_FOUND();

  const $set: Record<string, unknown> = {};
  if (b.repairer !== undefined) $set.repairer = b.repairer;
  if (b.costCents !== undefined) $set.costCents = b.costCents;
  if (b.note !== undefined) $set.note = b.note;

  if (b.action === 'send') {
    if (repair.status !== 'todo') throw new HttpError(409, 'Already at the repairer', 'REPAIR_SENT');
    await moveAssets(company, { batchId: `repair:${id}:send`, codes: [asset.code], to: { status: 'maintenance' }, note: `Réparation : ${repair.problem}`.slice(0, 280) });
    $set.status = 'at_repairer';
  }
  if (b.action === 'done') {
    const depot = await placeOf(company, b.depotId!, 'depot', 'depotId');
    await setCondition(company, asset.code, { condition: 'good', note: 'Réparée', batchId: `repair:${id}:done` });
    await moveAssets(company, { batchId: `repair:${id}:back`, codes: [asset.code], to: { status: 'depot', placeId: String(depot._id) }, note: 'Retour de réparation' });
    Object.assign($set, { status: 'done', closedAt: new Date() });
  }
  if (b.action === 'scrap') {
    await retireAsset(company, asset.code, { note: `Irréparable : ${repair.problem}`.slice(0, 280) });
    Object.assign($set, { status: 'scrapped', closedAt: new Date() });
  }
  if (b.action === 'done' || b.action === 'scrap') await AssetModel.updateOne({ _id: asset._id }, { $set: { inRepair: false } });

  await AssetRepair.updateOne({ _id: new Types.ObjectId(id) }, { $set });
  if (b.action) audit('logistics.repair_updated', { actorId: company.id, repairId: id, action: b.action });
  return (await toRepairs([(await AssetRepair.findById(id).lean())!]))[0];
}
