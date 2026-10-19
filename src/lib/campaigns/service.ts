import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { dayString, toDay, today } from '../teams/days';
import { Campaign, type CampaignDoc } from '@/models/Campaign';
import type { CampaignView, CreateCampaignBody, ListCampaignsQuery, UpdateCampaignBody } from './schemas';
import { editableFilter, statusFilter, statusOf } from './status';

/**
 * THE scope rule of this module: a brand only ever sees its own campaigns.
 * Every query ANDs this in; the owner always comes from the principal, never from the request.
 */
const scopeFor = (company: Principal) => ({ companyId: new Types.ObjectId(company.id) });

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function toCampaign(c: CampaignDoc): CampaignView {
  return {
    id: String(c._id),
    name: c.name,
    client: c.client,
    objective: c.objective ?? null,
    type: c.type,
    budget: c.budget,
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
async function findOwn(company: Principal, id: string) {
  const row = await Campaign.findOne({ $and: [{ _id: id }, scopeFor(company)] }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  return row;
}

/** After a conditional update matched nothing: 404 if the campaign isn't the caller's, else the given 409. */
async function conflictOr404(company: Principal, id: string, message: string, code: string): Promise<never> {
  await findOwn(company, id);
  throw new HttpError(409, message, code);
}

export async function listCampaigns(company: Principal, q: ListCampaignsQuery): Promise<CampaignView[]> {
  const filters: Record<string, unknown>[] = [scopeFor(company)];
  if (q.status) filters.push(statusFilter(q.status));
  if (q.type) filters.push({ type: q.type });
  if (q.q) {
    const re = new RegExp(escapeRegex(q.q), 'i');
    filters.push({ $or: [{ name: re }, { client: re }] });
  }
  const rows = await Campaign.find({ $and: filters }).sort({ startsAt: -1, _id: -1 }).limit(500).lean();
  return rows.map(toCampaign);
}

export async function getCampaign(company: Principal, id: string): Promise<CampaignView> {
  return toCampaign(await findOwn(company, id));
}

/** Creates a draft. It may not start in the past. */
export async function createCampaign(company: Principal, b: CreateCampaignBody): Promise<CampaignView> {
  const startsAt = toDay(b.startsAt);
  if (startsAt < today()) throw new HttpError(400, 'startsAt: must be today or later');
  const row = await Campaign.create({
    ...scopeFor(company),
    name: b.name,
    client: b.client,
    objective: b.objective,
    type: b.type,
    budget: b.budget,
    startsAt,
    endsAt: toDay(b.endsAt),
    createdBy: company.id,
  });
  audit('campaign.created', { actorId: company.id, campaignId: String(row._id) });
  return toCampaign(row.toObject());
}

/**
 * Edits a draft, or a launched campaign that is not over yet. Archived and finished campaigns are read-only (409).
 * A new start day may not be in the past, and the period must stay valid once merged with the stored dates.
 */
export async function updateCampaign(company: Principal, id: string, b: UpdateCampaignBody): Promise<CampaignView> {
  const current = await findOwn(company, id);
  const startsAt = b.startsAt ? toDay(b.startsAt) : current.startsAt;
  const endsAt = b.endsAt ? toDay(b.endsAt) : current.endsAt;
  if (b.startsAt && startsAt.getTime() !== current.startsAt.getTime() && startsAt < today()) {
    throw new HttpError(400, 'startsAt: must be today or later');
  }
  if (endsAt < startsAt) throw new HttpError(400, 'endsAt: must be on or after startsAt');

  const { name, client, type, budget, objective } = b;
  const set = { name, client, type, budget, startsAt, endsAt, ...(objective && { objective }) };
  const update: Record<string, unknown> = { $set: Object.fromEntries(Object.entries(set).filter(([, v]) => v !== undefined)) };
  if (objective === null) update.$unset = { objective: 1 };

  const row = await Campaign.findOneAndUpdate({ $and: [{ _id: id }, scopeFor(company), editableFilter()] }, update, { new: true, runValidators: true }).lean();
  if (!row) return conflictOr404(company, id, 'Campaign is archived or over and can no longer be edited', 'CAMPAIGN_LOCKED');
  audit('campaign.updated', { actorId: company.id, campaignId: id, fields: Object.keys(b) });
  return toCampaign(row);
}

/** Draft -> launched. A campaign whose last day has passed can't be launched. */
export async function launchCampaign(company: Principal, id: string): Promise<CampaignView> {
  const row = await Campaign.findOneAndUpdate(
    { $and: [{ _id: id }, scopeFor(company), { launchedAt: null, archivedAt: null, endsAt: { $gte: today() } }] },
    { $set: { launchedAt: new Date() } },
    { new: true },
  ).lean();
  if (!row) return conflictOr404(company, id, 'Only a draft that is not over can be launched', 'CAMPAIGN_NOT_LAUNCHABLE');
  audit('campaign.launched', { actorId: company.id, campaignId: id });
  return toCampaign(row);
}

export async function archiveCampaign(company: Principal, id: string): Promise<CampaignView> {
  const row = await Campaign.findOneAndUpdate(
    { $and: [{ _id: id }, scopeFor(company), { archivedAt: null }] },
    { $set: { archivedAt: new Date() } },
    { new: true },
  ).lean();
  if (!row) return conflictOr404(company, id, 'Campaign is already archived', 'CAMPAIGN_ARCHIVED');
  audit('campaign.archived', { actorId: company.id, campaignId: id });
  return toCampaign(row);
}

/** Only drafts can be deleted; a launched campaign is archived instead, so its history is kept. */
export async function deleteCampaign(company: Principal, id: string): Promise<void> {
  const res = await Campaign.deleteOne({ $and: [{ _id: id }, scopeFor(company), { launchedAt: null, archivedAt: null }] });
  if (res.deletedCount === 0) await conflictOr404(company, id, 'Only a draft can be deleted; archive a launched campaign', 'CAMPAIGN_NOT_DRAFT');
  audit('campaign.deleted', { actorId: company.id, campaignId: id });
}
