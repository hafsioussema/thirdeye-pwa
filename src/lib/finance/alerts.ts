import { Types } from 'mongoose';
import { Notification, NotificationType } from '@/models/Notification';
import { BudgetAllocation, type AllocationStatus, type BudgetAllocationDoc } from '@/models/BudgetAllocation';
import { Transaction } from '@/models/Transaction';
import { percentOf, sumTnd } from './types';

export const DEFAULT_ALERT_THRESHOLDS = [80, 90, 100] as const;

export interface AlertTriggerResult {
  triggered: boolean;
  /** The highest threshold that was newly crossed (and notified), if any. */
  threshold?: number;
  /** Consumption in %, `Infinity` when money was spent on a 0 TND envelope. */
  consumptionPercent: number;
  spentAmount: number;
}

/** Sorted, de-duplicated thresholds in (0, 100]; falls back to 80/90/100 when none are configured. */
export function normalizeThresholds(list?: readonly number[] | null): number[] {
  const source = list && list.length > 0 ? list : DEFAULT_ALERT_THRESHOLDS;
  const clean = source.map((n) => Math.round(n * 10) / 10).filter((n) => Number.isFinite(n) && n > 0 && n <= 100);
  return [...new Set(clean)].sort((a, b) => a - b);
}

/**
 * Pure decision: which thresholds are crossed now, and which one (the highest newly crossed) must be notified.
 * Thresholds no longer reached are dropped from `reached`, so they re-arm and notify again if crossed later.
 * A 0 TND envelope with any spending counts as fully consumed (every threshold reached).
 */
export function evaluateThresholds(input: {
  spent: number;
  allocated: number;
  thresholds: readonly number[];
  previouslyTriggered: readonly number[];
}): { percent: number; reached: number[]; notify: number | null } {
  const { spent, allocated } = input;
  const percent = allocated > 0 ? percentOf(spent, allocated) : spent > 0 ? Infinity : 0;
  const reached = input.thresholds.filter((t) => percent >= t);
  const previous = new Set(input.previouslyTriggered);
  const newlyReached = reached.filter((t) => !previous.has(t));
  return { percent, reached, notify: newlyReached.length > 0 ? Math.max(...newlyReached) : null };
}

/** Closed envelopes stay closed; otherwise the status follows the consumption. */
export function nextStatus(current: AllocationStatus, percent: number): AllocationStatus {
  if (current === 'closed') return 'closed';
  return percent >= 100 ? 'exceeded' : 'active';
}

/** Allocations saved before `triggeredThresholds` existed only have the 80/90/100 booleans. */
function previouslyTriggered(alloc: BudgetAllocationDoc): number[] {
  if (alloc.triggeredThresholds && alloc.triggeredThresholds.length > 0) return alloc.triggeredThresholds;
  const legacy: number[] = [];
  if (alloc.alertsTriggered?.at80) legacy.push(80);
  if (alloc.alertsTriggered?.at90) legacy.push(90);
  if (alloc.alertsTriggered?.at100) legacy.push(100);
  return legacy;
}

function alertText(alloc: BudgetAllocationDoc, threshold: number, percent: number, spent: number) {
  const target = alloc.region ? `Région ${alloc.region}` : alloc.teamName ? `Équipe ${alloc.teamName}` : alloc.name;
  const level = threshold >= 100 ? 'Dépassement de budget' : threshold >= 90 ? 'Alerte budget critique' : 'Alerte budget';
  const shownPercent = Number.isFinite(percent) ? `${percent.toFixed(1)}%` : 'un budget de 0 TND';
  return {
    title: `${level} (${threshold}%) : ${alloc.name}`,
    message: `Le budget pour ${target} a atteint ${shownPercent} (${spent.toFixed(3)} TND dépensés sur ${alloc.allocatedAmount.toFixed(3)} TND).`,
  };
}

const MAX_ATTEMPTS = 3;

/**
 * Recalculates the spent amount of an allocation from its validated expense transactions, notifies the company
 * when a configured threshold is newly crossed, re-arms thresholds that are no longer reached, and updates the
 * allocation. The write is conditional on `updatedAt` (optimistic concurrency), so two requests recalculating at
 * the same time cannot both send the same alert: the loser re-reads and finds the threshold already triggered.
 */
export async function checkAllocationThresholds(
  allocationId: Types.ObjectId | string,
  companyId: Types.ObjectId | string,
): Promise<AlertTriggerResult> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const alloc = await BudgetAllocation.findOne({ $and: [{ _id: allocationId }, { companyId }] }).lean();
    if (!alloc) return { triggered: false, consumptionPercent: 0, spentAmount: 0 };

    // The annual budget covers every expense of its year (campaigns included); any other allocation, its own.
    const scope = alloc.annualYear ? { date: { $gte: alloc.startDate, $lte: alloc.endDate } } : { allocationId: alloc._id };
    const expenses = await Transaction.find({
      $and: [scope, { companyId: alloc.companyId }, { type: 'expense' }, { status: 'validated' }],
    })
      .select('amount')
      .lean();
    const spentAmount = sumTnd(expenses.map((e) => e.amount));

    const { percent, reached, notify } = evaluateThresholds({
      spent: spentAmount,
      allocated: alloc.allocatedAmount,
      thresholds: normalizeThresholds(alloc.alertThresholds),
      previouslyTriggered: previouslyTriggered(alloc),
    });

    const now = new Date();
    const res = await BudgetAllocation.updateOne(
      { _id: alloc._id, updatedAt: alloc.updatedAt },
      {
        $set: {
          spentAmount,
          triggeredThresholds: reached,
          alertsTriggered: {
            at80: percent >= 80,
            at90: percent >= 90,
            at100: percent >= 100,
            lastAlertAt: notify !== null ? now : (alloc.alertsTriggered?.lastAlertAt ?? null),
          },
          status: nextStatus(alloc.status, percent),
        },
      },
    );
    if (res.matchedCount === 0) continue; // changed meanwhile: re-read and decide again

    if (notify !== null) {
      const { title, message } = alertText(alloc, notify, percent, spentAmount);
      await Notification.create({
        userId: alloc.companyId,
        allocationId: alloc._id,
        title,
        message,
        type: NotificationType.BUDGET_ALERT,
        link: '/app/finance',
        read: false,
      });
    }

    return { triggered: notify !== null, threshold: notify ?? undefined, consumptionPercent: percent, spentAmount };
  }
  throw new Error(`Budget allocation ${String(allocationId)} kept changing during threshold check`);
}

/**
 * Re-checks the company's annual budgets after its spending changed: those of the given days' years, or of this year
 * and last year when none are given. Each sends its own threshold alerts (checkAllocationThresholds).
 */
export async function checkAnnualBudgets(companyId: Types.ObjectId | string, days: Date[] = []): Promise<void> {
  const thisYear = new Date().getUTCFullYear();
  const years = days.length ? [...new Set(days.map((d) => d.getUTCFullYear()))] : [thisYear, thisYear - 1];
  const annual = await BudgetAllocation.find({ companyId, annualYear: { $in: years } }, { _id: 1 }).lean();
  for (const a of annual) await checkAllocationThresholds(a._id, companyId);
}
