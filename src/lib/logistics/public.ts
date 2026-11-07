import { Types } from 'mongoose';
import type { LogisticsCost } from '../campaigns/emna-integrations';
import { Asset } from '@/models/Asset';
import { AssetEvent } from '@/models/AssetEvent';
import { AssetRepair } from '@/models/AssetRepair';
import { LogisticsOrder } from '@/models/LogisticsOrder';
import { LogisticsPlace } from '@/models/LogisticsPlace';
import { LogisticsTour } from '@/models/LogisticsTour';

/**
 * What the logistics module (5) offers the others. Module 2 (Campaigns) calls these functions, never the models.
 * Server only.
 */

/** One cost of a campaign. `id` stays the same for the same cost: upsert by it (an amount can be corrected later). */
export type CampaignLogisticsCost = LogisticsCost & { id: string };

const day = (d: Date) => d.toISOString().slice(0, 10);
const tnd = (cents: number) => Math.round(cents) / 100;
const isId = (s: string) => /^[a-f\d]{24}$/i.test(s);

/**
 * The logistics costs of one of a brand's campaigns, from the orders tied to it (a return carries its delivery's
 * campaign):
 * - `order:<id>`, logistique: the order's share of a run's transport, once the run is finished and costs more than 0,
 *   on the run's day. A run's cost is split equally between its stops, to the cent.
 * - `repair:<id>`, materiel: a repair file opened from one of these returns, once its cost is more than 0, on the day it
 *   was closed (opened, while still open).
 * - `loss:<assetId>`, materiel: the replacement value of a piece missing at a reception of one of these orders and
 *   declared lost, on the day it was. It goes away if the piece is found again.
 * Amounts in TND, days as YYYY-MM-DD, oldest first. Unknown or another brand's campaign: an empty list.
 */
export async function costsForCampaign(companyId: string, campaignId: string): Promise<CampaignLogisticsCost[]> {
  if (!isId(companyId) || !isId(campaignId)) return [];
  const scope = { companyId: new Types.ObjectId(companyId) };
  const orders = await LogisticsOrder.find({ ...scope, campaignId: new Types.ObjectId(campaignId), status: { $ne: 'cancelled' } }).lean();
  if (!orders.length) return [];

  const [tours, sites, repairs] = await Promise.all([
    LogisticsTour.find({ ...scope, _id: { $in: orders.flatMap((o) => o.tourId ?? []) }, status: 'done' }, { date: 1 }).lean(),
    LogisticsPlace.find({ ...scope, _id: { $in: orders.map((o) => o.siteId) } }, { name: 1 }).lean(),
    AssetRepair.find({ ...scope, orderId: { $in: orders.map((o) => o._id) }, costCents: { $gt: 0 } }).lean(),
  ]);
  const tourDay = new Map(tours.map((t) => [String(t._id), t.date]));
  const siteName = new Map(sites.map((p) => [String(p._id), p.name]));
  const out: CampaignLogisticsCost[] = [];

  for (const o of orders) {
    const on = o.tourId ? tourDay.get(String(o.tourId)) : undefined;
    if (!on || !(o.costCents && o.costCents > 0)) continue;
    const where = siteName.get(String(o.siteId)) ?? '';
    out.push({ id: `order:${o._id}`, category: 'logistique', label: `${o.kind === 'return' ? 'Transport retour' : 'Transport'}, ${where}`, amount: tnd(o.costCents), spentOn: day(on) });
  }

  // Missing at a reception of one of these orders, and lost now: the latest such order holds the loss.
  const missingAt = new Map<string, Date>();
  for (const o of orders) for (const i of o.incidents ?? []) if (i.type === 'missing' && i.code && !(missingAt.get(i.code)! > i.at)) missingAt.set(i.code, i.at);
  const pieces = await Asset.find({ ...scope, _id: { $in: [...new Set([...orders.flatMap((o) => o.picked), ...repairs.map((r) => r.assetId)].map(String))] } }, { code: 1, name: 1, status: 1, valueCents: 1 }).lean();
  const lost = pieces.filter((a) => a.status === 'lost' && missingAt.has(a.code) && (a.valueCents ?? 0) > 0);
  const lostOn = new Map((await AssetEvent.find({ ...scope, assetId: { $in: lost.map((a) => a._id) }, type: 'moved', 'to.status': 'lost' }, { assetId: 1, at: 1 }).sort({ at: 1 }).lean()).map((e) => [String(e.assetId), e.at]));
  for (const a of lost) {
    out.push({ id: `loss:${a._id}`, category: 'materiel', label: `Perte, ${a.name} (${a.code})`, amount: tnd(a.valueCents!), spentOn: day(lostOn.get(String(a._id)) ?? missingAt.get(a.code)!) });
  }

  const piece = new Map(pieces.map((a) => [String(a._id), a]));
  for (const r of repairs) {
    const a = piece.get(String(r.assetId));
    out.push({ id: `repair:${r._id}`, category: 'materiel', label: `Réparation, ${a ? `${a.name} (${a.code})` : 'pièce'}`, amount: tnd(r.costCents!), spentOn: day(r.closedAt ?? r.openedAt) });
  }
  return out.sort((x, y) => x.spentOn.localeCompare(y.spentOn) || x.id.localeCompare(y.id));
}
