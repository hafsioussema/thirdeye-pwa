import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { dayString, toDay, today } from '../teams/days';
import { Campaign, type CampaignDoc } from '@/models/Campaign';
import { CampaignExpense } from '@/models/CampaignExpense';
import { BudgetAllocation } from '@/models/BudgetAllocation';
import { DEFAULT_ALERT_THRESHOLDS, normalizeThresholds } from '@/lib/finance/alerts';
import { syncCampaignFinance } from '@/lib/finance/campaign-sync';
import { configuredChains } from './chain';
import { chainOf, DEFAULT_CHAIN } from './chains';
import { logisticsCatalog } from './providers';
import type { CampaignView, CreateCampaignBody, ListCampaignsQuery, NeedsInput, UpdateCampaignBody } from './schemas';
import { removeReceipts } from './receipt-store';
import { editableFilter, statusFilter, statusOf } from './status';
import { type CampaignNeeds, isObjective, normalizeTnd, sumTnd } from './types';

/**
 * THE scope rule of this module: a brand only ever sees its own campaigns (and their expenses).
 * Every query ANDs this in; the owner always comes from the principal, never from the request.
 */
export const scopeFor = (company: Principal) => ({ companyId: new Types.ObjectId(company.id) });

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Rounds a MongoDB sum back to millimes. */
const toMillimes = (v: number) => Math.round(v * 1000) / 1000;

const DEFAULT_WARN_AT = DEFAULT_ALERT_THRESHOLDS[0];

/**
 * Each campaign's alert threshold, in %: the lowest threshold of its Finance envelope, where the brand sets them, so the
 * campaign page, the dashboard and Finance warn at the same point. 80 when the envelope doesn't exist yet. One query.
 */
export async function warnAtByCampaign(company: Principal, ids: Types.ObjectId[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const envelopes = await BudgetAllocation.find({ $and: [scopeFor(company), { type: 'campaign' }, { campaignId: { $in: ids } }] }, { campaignId: 1, alertThresholds: 1 }).lean();
  return new Map(envelopes.map((a) => [String(a.campaignId), normalizeThresholds(a.alertThresholds)[0] ?? DEFAULT_WARN_AT]));
}

const warnAtOf = async (company: Principal, id: Types.ObjectId) => (await warnAtByCampaign(company, [id])).get(String(id)) ?? DEFAULT_WARN_AT;

export function toCampaign(c: CampaignDoc, spent = 0, warnAt: number = DEFAULT_WARN_AT): CampaignView {
  return {
    id: String(c._id),
    name: c.name,
    client: c.client,
    objective: !c.objectiveLabel && isObjective(c.objective) ? c.objective : null,
    objectiveLabel: c.objectiveLabel ?? null,
    missionLabel: c.missionLabel ?? null,
    products: c.products?.categories?.length ? { categories: [...c.products.categories], names: [...(c.products.names ?? [])] } : null,
    type: c.type,
    chain: chainOf(c.chain).key,
    needs: c.needs ? { promoters: { count: c.needs.promoters.count, level: c.needs.promoters.level ?? null }, logistics: c.needs.logistics.map(({ itemId, label, unitPrice, quantity }) => ({ itemId, label, unitPrice, quantity })) } : null,
    budget: c.budget,
    allocations: (c.allocations ?? []).map(({ category, amount }) => ({ category, amount })),
    spent,
    warnAt,
    startsAt: dayString(c.startsAt),
    endsAt: dayString(c.endsAt),
    status: statusOf(c),
    launchedAt: c.launchedAt?.toISOString() ?? null,
    archivedAt: c.archivedAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

/** The caller's campaign, or 404 (also for another brand's campaign, so its existence is not revealed). */
export async function findOwn(company: Principal, id: string) {
  const row = await Campaign.findOne({ $and: [{ _id: id }, scopeFor(company)] }).lean();
  if (!row) throw new HttpError(404, 'Introuvable');
  return row;
}

/** After a conditional update matched nothing: 404 if the campaign isn't the caller's, else the given 409. */
async function conflictOr404(company: Principal, id: string, message: string, code: string): Promise<never> {
  await findOwn(company, id);
  throw new HttpError(409, message, code);
}

/** Total spent per campaign id, in one query for the whole list. */
export async function spentByCampaign(company: Principal, ids: Types.ObjectId[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await CampaignExpense.aggregate<{ _id: Types.ObjectId; total: number }>([
    { $match: { $and: [scopeFor(company), { campaignId: { $in: ids } }] } },
    { $group: { _id: '$campaignId', total: { $sum: '$amount' } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), toMillimes(r.total)]));
}

const spentOn = async (company: Principal, id: Types.ObjectId) => (await spentByCampaign(company, [id])).get(String(id)) ?? 0;

export async function listCampaigns(company: Principal, q: ListCampaignsQuery): Promise<CampaignView[]> {
  const filters: Record<string, unknown>[] = [scopeFor(company)];
  if (q.status) filters.push(statusFilter(q.status));
  if (q.type) filters.push({ type: q.type });
  if (q.q) {
    const re = new RegExp(escapeRegex(q.q), 'i');
    filters.push({ $or: [{ name: re }, { client: re }] });
  }
  const rows = await Campaign.find({ $and: filters }).sort({ startsAt: -1, _id: -1 }).limit(500).lean();
  const ids = rows.map((r) => r._id);
  const [spent, warnAt] = await Promise.all([spentByCampaign(company, ids), warnAtByCampaign(company, ids)]);
  return rows.map((r) => toCampaign(r, spent.get(String(r._id)) ?? 0, warnAt.get(String(r._id))));
}

export async function getCampaign(company: Principal, id: string): Promise<CampaignView> {
  const row = await findOwn(company, id);
  return toCampaign(row, await spentOn(company, row._id), await warnAtOf(company, row._id));
}

/**
 * Prices the logistics items from the brand's own catalogue, so the campaign keeps what was chosen. 400 for an item the
 * brand doesn't have, or more pieces than it has in working order. Without `logistics` (the form no longer asks: the
 * logistics module plans the equipment), `keep` is kept as is.
 */
async function resolveNeeds(company: Principal, n: NeedsInput, keep: CampaignNeeds['logistics'] = []): Promise<CampaignNeeds> {
  if (!n.logistics) return { promoters: n.promoters, logistics: keep };
  const catalogue = new Map((await logisticsCatalog.items(company)).map((i) => [i.id, i]));
  const logistics = n.logistics.map(({ itemId, quantity }) => {
    const item = catalogue.get(itemId);
    if (!item) throw new HttpError(400, `needs.logistics : article inconnu ${itemId}`);
    if (item.available !== undefined && quantity > item.available) throw new HttpError(400, `needs.logistics : seulement ${item.available} ${itemId} en état de marche`);
    return { itemId, label: item.label, unitPrice: item.unitPrice, quantity };
  });
  return { promoters: n.promoters, logistics };
}

/** Creates a draft, or a launched campaign with `launch`. It may not start in the past. Stands are booked by the caller. */
export async function createCampaign(company: Principal, b: CreateCampaignBody): Promise<CampaignView> {
  const startsAt = toDay(b.startsAt);
  if (startsAt < today()) throw new HttpError(400, "startsAt : doit être aujourd'hui ou après");
  const available = configuredChains();
  if (b.chain && !available.includes(b.chain)) throw new HttpError(400, "chain : ce réseau n'est pas disponible");
  const row = await Campaign.create({
    ...scopeFor(company),
    name: b.name,
    client: b.client,
    objective: b.objective,
    objectiveLabel: b.objectiveLabel ?? null,
    type: b.type,
    missionLabel: b.missionLabel ?? null,
    products: b.products ?? null,
    chain: b.chain ?? available[0] ?? DEFAULT_CHAIN,
    needs: await resolveNeeds(company, b.needs),
    ...(b.launch && { launchedAt: new Date() }),
    budget: normalizeTnd(b.budget),
    allocations: b.allocations,
    startsAt,
    endsAt: toDay(b.endsAt),
    createdBy: company.id,
  });
  audit('campaign.created', { actorId: company.id, campaignId: String(row._id), launched: Boolean(b.launch) });
  await syncCampaignFinance(company.id, row._id); // its Finance envelope
  return toCampaign(row.toObject());
}

/**
 * Edits a draft, or a launched campaign that is not over yet. Archived and finished campaigns are read-only (409).
 * A new start day may not be in the past, and the period must stay valid once merged with the stored dates.
 * The budget may not drop below what is already spent (409), and the split may not exceed the budget (400).
 */
export async function updateCampaign(company: Principal, id: string, b: UpdateCampaignBody): Promise<CampaignView> {
  const current = await findOwn(company, id);

  if (current.launchedAt) {
    if (b.type && b.type !== current.type) {
      throw new HttpError(409, 'Le type de mission ne peut plus changer une fois la campagne lancée', 'CAMPAIGN_TYPE_LOCKED');
    }
    if (b.startsAt && toDay(b.startsAt).getTime() !== current.startsAt.getTime()) {
      throw new HttpError(409, 'Les dates ne peuvent plus changer une fois la campagne lancée', 'CAMPAIGN_DATES_LOCKED');
    }
    if (b.endsAt && toDay(b.endsAt).getTime() !== current.endsAt.getTime()) {
      throw new HttpError(409, 'Les dates ne peuvent plus changer une fois la campagne lancée', 'CAMPAIGN_DATES_LOCKED');
    }
  }
  const startsAt = b.startsAt ? toDay(b.startsAt) : current.startsAt;
  const endsAt = b.endsAt ? toDay(b.endsAt) : current.endsAt;
  if (b.startsAt && startsAt.getTime() !== current.startsAt.getTime() && startsAt < today()) {
    throw new HttpError(400, "startsAt : doit être aujourd'hui ou après");
  }
  if (endsAt < startsAt) throw new HttpError(400, 'endsAt : doit être le même jour que startsAt ou après');

  const budget = b.budget ?? current.budget;
  const split = b.allocations === undefined ? current.allocations : b.allocations;
  if (split && sumTnd(split.map((a) => a.amount)) > budget) throw new HttpError(400, 'allocations : le total ne peut pas dépasser le budget');
  const spent = await spentOn(company, current._id);
  if (b.budget !== undefined && budget < spent) {
    throw new HttpError(409, `Le budget ne peut pas être inférieur à ce qui est déjà dépensé (${spent} TND)`, 'BUDGET_BELOW_SPENT');
  }

  const { name, client, type, objective, objectiveLabel, products, allocations } = b;
  const needs = b.needs && (await resolveNeeds(company, b.needs, current.needs?.logistics ?? []));
  // A standard objective replaces the brand's own and the other way round. A new type without a mission name goes back
  // to the type's standard name (the old name was for the old type).
  const missionLabel = b.missionLabel !== undefined ? b.missionLabel : type !== undefined ? null : undefined;
  const set = {
    name, client, type, objective, products, needs, budget: b.budget, startsAt, endsAt, missionLabel,
    objectiveLabel: objectiveLabel ?? (objective !== undefined ? null : undefined),
    ...(allocations && { allocations }),
  };
  const unset = { ...(allocations === null && { allocations: 1 }), ...(objectiveLabel !== undefined && { objective: 1 }) };
  const update: Record<string, unknown> = { $set: Object.fromEntries(Object.entries(set).filter(([, v]) => v !== undefined)) };
  if (Object.keys(unset).length) update.$unset = unset;

  const row = await Campaign.findOneAndUpdate({ $and: [{ _id: id }, scopeFor(company), editableFilter()] }, update, { returnDocument: 'after', runValidators: true }).lean();
  if (!row) return conflictOr404(company, id, 'La campagne est archivée ou terminée : elle ne peut plus être modifiée', 'CAMPAIGN_LOCKED');
  audit('campaign.updated', { actorId: company.id, campaignId: id, fields: Object.keys(b) });
  await syncCampaignFinance(company.id, row._id); // name, budget or dates of its envelope
  return toCampaign(row, spent, await warnAtOf(company, row._id));
}

/** Draft -> launched. A campaign whose last day has passed can't be launched. */
export async function launchCampaign(company: Principal, id: string): Promise<CampaignView> {
  const row = await Campaign.findOneAndUpdate(
    { $and: [{ _id: id }, scopeFor(company), { launchedAt: null, archivedAt: null, endsAt: { $gte: today() } }] },
    { $set: { launchedAt: new Date() } },
    { returnDocument: 'after' },
  ).lean();
  if (!row) return conflictOr404(company, id, "Seul un brouillon dont la période n'est pas passée peut être lancé", 'CAMPAIGN_NOT_LAUNCHABLE');
  audit('campaign.launched', { actorId: company.id, campaignId: id });
  return toCampaign(row, await spentOn(company, row._id), await warnAtOf(company, row._id));
}

export async function archiveCampaign(company: Principal, id: string): Promise<CampaignView> {
  const row = await Campaign.findOneAndUpdate(
    { $and: [{ _id: id }, scopeFor(company), { archivedAt: null }] },
    { $set: { archivedAt: new Date() } },
    { returnDocument: 'after' },
  ).lean();
  if (!row) return conflictOr404(company, id, 'La campagne est déjà archivée', 'CAMPAIGN_ARCHIVED');
  audit('campaign.archived', { actorId: company.id, campaignId: id });
  await syncCampaignFinance(company.id, row._id); // closes its envelope
  return toCampaign(row, await spentOn(company, row._id), await warnAtOf(company, row._id));
}

/** Only drafts can be deleted, together with their expenses; a launched campaign is archived instead, so its history is kept. */
export async function deleteCampaign(company: Principal, id: string): Promise<void> {
  const res = await Campaign.deleteOne({ $and: [{ _id: id }, scopeFor(company), { launchedAt: null, archivedAt: null }] });
  if (res.deletedCount === 0) await conflictOr404(company, id, 'Seul un brouillon peut être supprimé : archivez une campagne lancée', 'CAMPAIGN_NOT_DRAFT');
  const expenses = { $and: [scopeFor(company), { campaignId: new Types.ObjectId(id) }] };
  const receipts = await CampaignExpense.find({ $and: [expenses, { receipt: { $exists: true } }] }, { receipt: 1 }).lean();
  const { deletedCount } = await CampaignExpense.deleteMany(expenses);
  await removeReceipts(receipts.flatMap((e) => (e.receipt ? [e.receipt.fileId] : [])));
  audit('campaign.deleted', { actorId: company.id, campaignId: id, expensesDeleted: deletedCount });
  await syncCampaignFinance(company.id, id); // removes its envelope and mirrored transactions
}
