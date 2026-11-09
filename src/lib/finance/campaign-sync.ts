import { type AnyBulkWriteOperation, Types } from 'mongoose';
import { Campaign, type CampaignDoc } from '@/models/Campaign';
import { CampaignExpense, type CampaignExpenseDoc } from '@/models/CampaignExpense';
import { CampaignSpace } from '@/models/CampaignSpace';
import { OPEN_SPACE_STATUSES } from '@/lib/campaigns/types';
import { BudgetAllocation, type BudgetAllocationDoc } from '@/models/BudgetAllocation';
import { Transaction, type TransactionDoc } from '@/models/Transaction';
import { checkAllocationThresholds, checkAnnualBudgets } from './alerts';
import { sumTnd } from './types';
import { CATCH_UP, throttled } from '@/lib/campaigns/throttle';

/**
 * Campaigns are the source of truth for campaign money; Finance mirrors them so its KPIs, breakdowns, alerts and PDF
 * report include every campaign:
 *   - each campaign has one `BudgetAllocation` of type "campaign" (name, budget, dates; closed once archived);
 *   - each campaign expense has one validated expense `Transaction` (`campaignExpenseId`), filed in that envelope.
 * Finance never edits these mirrors (see the guards in service.ts). `syncCampaignFinance` reconciles everything in
 * one idempotent pass, so it serves both after a campaign write and as a self-healing backfill when Finance is read.
 */

type CampaignLite = Pick<CampaignDoc, '_id' | 'name' | 'budget' | 'startsAt' | 'endsAt' | 'archivedAt' | 'createdBy'>;
type EnvelopeLite = Pick<BudgetAllocationDoc, '_id' | 'campaignId' | 'name' | 'allocatedAmount' | 'startDate' | 'endDate' | 'status' | 'spentAmount'> & { region?: string | null };
type ExpenseLite = Pick<CampaignExpenseDoc, '_id' | 'campaignId' | 'category' | 'label' | 'amount' | 'spentOn' | 'reference' | 'createdBy'>;
type MirrorLite = Pick<TransactionDoc, '_id' | 'campaignExpenseId' | 'campaignId' | 'allocationId' | 'type' | 'amount' | 'category' | 'label' | 'date' | 'reference' | 'status'>;

const sameDay = (a: Date, b: Date) => a.getTime() === b.getTime();
const sameId = (a: Types.ObjectId | null | undefined, b: Types.ObjectId | null | undefined) => String(a ?? '') === String(b ?? '');

/** The region of a campaign whose stands are in several cities. Shown as is in Finance and its PDF report. */
export const MULTI_REGION = 'Plusieurs régions';

/**
 * A campaign's region, from the cities of its stands still on (requested, negotiating, accepted): the city when they
 * share one, MULTI_REGION when they don't, null before any stand is booked. Case and spaces don't split a city.
 */
export function regionOf(cities: readonly string[]): string | null {
  const byKey = new Map<string, string>();
  for (const raw of cities) {
    const city = raw.trim().replace(/\s+/g, ' ');
    if (city && !byKey.has(city.toLowerCase())) byKey.set(city.toLowerCase(), city);
  }
  if (byKey.size === 0) return null;
  return byKey.size === 1 ? [...byKey.values()][0] : MULTI_REGION;
}

/** What a campaign's envelope must hold, as a `$set` of the fields that differ; null when it is up to date. */
export function envelopeChanges(c: CampaignLite, current?: EnvelopeLite, region: string | null = null): Record<string, unknown> | null {
  const want = { name: c.name, allocatedAmount: c.budget, startDate: c.startsAt, endDate: c.endsAt };
  const set: Record<string, unknown> = {};
  if (!current || current.name !== want.name) set.name = want.name;
  // The region follows the campaign's stands (regionOf), so Finance's region breakdown includes campaign money.
  if (!current || (current.region ?? null) !== region) set.region = region;
  if (!current || current.allocatedAmount !== want.allocatedAmount) set.allocatedAmount = want.allocatedAmount;
  if (!current || !sameDay(current.startDate, want.startDate)) set.startDate = want.startDate;
  if (!current || !sameDay(current.endDate, want.endDate)) set.endDate = want.endDate;
  // An archived campaign is read-only: its envelope is closed. The threshold check keeps "active"/"exceeded" otherwise.
  if (c.archivedAt && current?.status !== 'closed') set.status = 'closed';
  return Object.keys(set).length ? set : null;
}

/** The fields of the transaction mirroring an expense. A 0 TND expense has no mirror (a transaction is > 0). */
export function mirrorFields(e: ExpenseLite, allocationId: Types.ObjectId) {
  if (!(e.amount > 0)) return null;
  return {
    allocationId,
    campaignId: e.campaignId,
    type: 'expense' as const,
    amount: e.amount,
    category: e.category,
    label: e.label,
    date: e.spentOn,
    reference: e.reference ?? null,
    status: 'validated' as const,
  };
}

/** A `$set` of what differs between a mirror and its expense; null when it is up to date. */
export function mirrorChanges(want: NonNullable<ReturnType<typeof mirrorFields>>, current: MirrorLite): Record<string, unknown> | null {
  const set: Record<string, unknown> = {};
  if (!sameId(current.allocationId, want.allocationId)) set.allocationId = want.allocationId;
  if (!sameId(current.campaignId, want.campaignId)) set.campaignId = want.campaignId;
  if (current.type !== want.type) set.type = want.type;
  if (current.amount !== want.amount) set.amount = want.amount;
  if (current.category !== want.category) set.category = want.category;
  if (current.label !== want.label) set.label = want.label;
  if (!sameDay(current.date, want.date)) set.date = want.date;
  if ((current.reference ?? null) !== want.reference) set.reference = want.reference;
  if (current.status !== want.status) set.status = want.status;
  return Object.keys(set).length ? set : null;
}

/** A duplicate-key error, or a bulk write whose only failures are duplicate keys (`writeErrors` is one or many). */
const isDuplicateKey = (e: unknown) => {
  const err = e as { code?: number; writeErrors?: { code?: number } | { code?: number }[] };
  const writes = [err.writeErrors ?? []].flat();
  return writes.length ? writes.every((w) => w.code === 11000) : err.code === 11000;
};

/** A concurrent sync already wrote the same row: that is the outcome we wanted, not an error. */
async function ignoringDuplicates(write: PromiseLike<unknown>) {
  try {
    await write;
  } catch (e) {
    if (!isDuplicateKey(e)) throw e;
  }
}

/**
 * Brings Finance in line with the company's campaigns: all of them, or only `campaignId`. Creates, updates or
 * removes envelopes and mirrored transactions, then recomputes the spend and alerts of every envelope it changed
 * (or whose stored spend was off). Throws on a database error; see `syncCampaignFinance` for the safe variant.
 */
export async function reconcileCampaignFinance(companyId: Types.ObjectId | string, campaignId?: Types.ObjectId | string): Promise<void> {
  const company = new Types.ObjectId(String(companyId));
  const one = campaignId ? new Types.ObjectId(String(campaignId)) : null;
  const ofCampaign = one ? [{ campaignId: one }] : [];

  const [campaigns, envelopes, spaces] = await Promise.all([
    Campaign.find({ $and: [{ companyId: company }, ...(one ? [{ _id: one }] : [])] })
      .select('name budget startsAt endsAt archivedAt createdBy')
      .lean<CampaignLite[]>(),
    BudgetAllocation.find({ $and: [{ companyId: company }, { type: 'campaign' }, { campaignId: one ?? { $ne: null } }] })
      .select('campaignId name allocatedAmount startDate endDate status spentAmount region')
      .lean<EnvelopeLite[]>(),
    CampaignSpace.find({ $and: [{ companyId: company }, { status: { $in: OPEN_SPACE_STATUSES } }, ...ofCampaign] }, { campaignId: 1, stand: 1 }).lean(), // whole `stand`: a 'stand.city' path hides it from the type
  ]);
  const citiesOf = new Map<string, string[]>();
  for (const s of spaces) citiesOf.set(String(s.campaignId), [...(citiesOf.get(String(s.campaignId)) ?? []), s.stand.city]);

  // 1. Envelopes: one per campaign; an envelope whose campaign is gone (a deleted draft) goes with its mirrors.
  const touched = new Set<string>();
  const envelopeOf = new Map(envelopes.map((a) => [String(a.campaignId), a]));
  const live = new Set(campaigns.map((c) => String(c._id)));
  for (const c of campaigns) {
    const current = envelopeOf.get(String(c._id));
    const set = envelopeChanges(c, current, regionOf(citiesOf.get(String(c._id)) ?? []));
    if (!set) continue;
    if (current) {
      await BudgetAllocation.updateOne({ _id: current._id }, { $set: set });
      touched.add(String(current._id));
    } else {
      const { status = 'active', ...rest } = set;
      await ignoringDuplicates(
        BudgetAllocation.updateOne(
          { companyId: company, type: 'campaign', campaignId: c._id },
          {
            $set: rest,
            $setOnInsert: {
              status, spentAmount: 0, alertThresholds: [80, 90, 100], triggeredThresholds: [],
              alertsTriggered: { at80: false, at90: false, at100: false, lastAlertAt: null },
              teamId: null, // region is in `rest`: it follows the stands teamName: null, categoryCode: null, notes: null, createdBy: c.createdBy,
            },
          },
          { upsert: true },
        ),
      );
    }
  }
  const gone = envelopes.filter((a) => !live.has(String(a.campaignId)));
  if (gone.length) {
    const ids = gone.map((a) => a._id);
    await Transaction.deleteMany({ $and: [{ companyId: company }, { allocationId: { $in: ids } }, { campaignExpenseId: { $ne: null } }] });
    await BudgetAllocation.deleteMany({ $and: [{ companyId: company }, { _id: { $in: ids } }] });
  }

  // Envelope ids after the upserts above.
  const fresh = await BudgetAllocation.find({ $and: [{ companyId: company }, { type: 'campaign' }, { campaignId: one ?? { $ne: null } }] })
    .select('campaignId spentAmount')
    .lean<Pick<BudgetAllocationDoc, '_id' | 'campaignId' | 'spentAmount'>[]>();
  const envelopeId = new Map(fresh.map((a) => [String(a.campaignId), a._id]));

  // 2. Mirrors: one validated expense transaction per campaign expense.
  const [expenses, mirrors] = await Promise.all([
    CampaignExpense.find({ $and: [{ companyId: company }, ...ofCampaign] })
      .select('campaignId category label amount spentOn reference createdBy')
      .lean<ExpenseLite[]>(),
    Transaction.find({ $and: [{ companyId: company }, { campaignExpenseId: { $ne: null } }, ...ofCampaign] })
      .select('campaignExpenseId campaignId allocationId type amount category label date reference status')
      .lean<MirrorLite[]>(),
  ]);
  const mirrorOf = new Map(mirrors.map((m) => [String(m.campaignExpenseId), m]));
  const ops: AnyBulkWriteOperation<TransactionDoc>[] = [];
  const now = new Date();
  const kept = new Set<string>();
  const expectedSpent = new Map<string, number[]>();

  for (const e of expenses) {
    const allocationId = envelopeId.get(String(e.campaignId));
    if (!allocationId) continue; // expense of a campaign that no longer exists: nothing to mirror
    const want = mirrorFields(e, allocationId);
    if (!want) continue; // its mirror, if any, is removed below
    kept.add(String(e._id));
    expectedSpent.set(String(allocationId), [...(expectedSpent.get(String(allocationId)) ?? []), want.amount]);
    const current = mirrorOf.get(String(e._id));
    if (!current) {
      ops.push({
        insertOne: {
          document: { ...want, companyId: company, campaignExpenseId: e._id, currency: 'TND', createdBy: e.createdBy, createdAt: now, updatedAt: now },
        },
      });
      touched.add(String(allocationId));
      continue;
    }
    const set = mirrorChanges(want, current);
    if (set) {
      ops.push({ updateOne: { filter: { _id: current._id }, update: { $set: set } } });
      touched.add(String(allocationId));
      if (current.allocationId && !sameId(current.allocationId, allocationId)) touched.add(String(current.allocationId));
    }
  }
  for (const m of mirrors) {
    if (kept.has(String(m.campaignExpenseId))) continue;
    ops.push({ deleteOne: { filter: { _id: m._id } } });
    if (m.allocationId) touched.add(String(m.allocationId));
  }
  if (ops.length) await ignoringDuplicates(Transaction.bulkWrite(ops, { ordered: false }));

  // 3. Spend and alerts. Also heals an envelope whose stored spend drifted (e.g. an earlier sync failed half way).
  for (const a of fresh) {
    if (sumTnd(expectedSpent.get(String(a._id)) ?? []) !== a.spentAmount) touched.add(String(a._id));
  }
  const goneIds = new Set(gone.map((a) => String(a._id)));
  for (const id of touched) {
    if (!goneIds.has(id)) await checkAllocationThresholds(id, company);
  }
  // Campaign spend counts in the annual budget too.
  if (ops.length || touched.size) await checkAnnualBudgets(company);
}

/**
 * `reconcileCampaignFinance` that never fails the caller: the campaign write already succeeded, and the next read of
 * Finance reconciles again. Call it after any change to a campaign or its expenses, and before reading Finance.
 */
export async function syncCampaignFinance(companyId: Types.ObjectId | string, campaignId?: Types.ObjectId | string): Promise<void> {
  try {
    // One campaign (after a change to it): at once. All of them (a page or report about to read Finance): every
    // CATCH_UP.finance at most, since each change already synced its own campaign.
    if (campaignId) await reconcileCampaignFinance(companyId, campaignId);
    else await throttled(`finance:${String(companyId)}`, CATCH_UP.finance, () => reconcileCampaignFinance(companyId));
  } catch (e) {
    console.error('Campaign finance sync failed', { campaignId: campaignId ? String(campaignId) : 'all', error: e instanceof Error ? e.name : 'unknown' });
  }
}
