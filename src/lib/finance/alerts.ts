import { Types } from 'mongoose';
import { Notification, NotificationType } from '@/models/Notification';
import { BudgetAllocation, type BudgetAllocationDoc } from '@/models/BudgetAllocation';
import { Transaction } from '@/models/Transaction';
import { percentOf, sumTnd } from './types';

export interface AlertTriggerResult {
  triggered: boolean;
  threshold?: 80 | 90 | 100;
  consumptionPercent: number;
  spentAmount: number;
}

/**
 * Recalculates the spent amount of an allocation from all validated expense transactions,
 * checks if any alert threshold (80%, 90%, 100%) has been reached or crossed,
 * triggers notifications accordingly, and updates the allocation.
 */
export async function checkAllocationThresholds(
  allocationId: Types.ObjectId | string,
  companyId: Types.ObjectId | string,
): Promise<AlertTriggerResult> {
  const alloc = await BudgetAllocation.findOne({
    $and: [{ _id: allocationId }, { companyId }],
  });
  if (!alloc) return { triggered: false, consumptionPercent: 0, spentAmount: 0 };

  // Calculate actual total spent on this allocation
  const expenses = await Transaction.find({
    $and: [
      { allocationId: alloc._id },
      { companyId: alloc.companyId },
      { type: 'expense' },
      { status: { $ne: 'rejected' } },
    ],
  }).lean();

  const spentAmount = sumTnd(expenses.map((e) => e.amount));
  const percent = percentOf(spentAmount, alloc.allocatedAmount);

  let newAt80 = alloc.alertsTriggered.at80;
  let newAt90 = alloc.alertsTriggered.at90;
  let newAt100 = alloc.alertsTriggered.at100;
  let thresholdTriggered: 80 | 90 | 100 | undefined;
  let notificationTitle = '';
  let notificationMessage = '';

  const targetLabel = alloc.region ? `Région ${alloc.region}` : alloc.teamName ? `Équipe ${alloc.teamName}` : alloc.name;

  // Check 100% threshold
  if (percent >= 100 && !alloc.alertsTriggered.at100) {
    newAt100 = true;
    newAt90 = true;
    newAt80 = true;
    thresholdTriggered = 100;
    notificationTitle = `Budget Dépassement (100%+) : ${alloc.name}`;
    notificationMessage = `Attention : Le budget pour ${targetLabel} a atteint ${percent.toFixed(1)}% (${spentAmount.toFixed(3)} TND dépensés sur ${alloc.allocatedAmount.toFixed(3)} TND).`;
  }
  // Check 90% threshold
  else if (percent >= 90 && !alloc.alertsTriggered.at90) {
    newAt90 = true;
    newAt80 = true;
    thresholdTriggered = 90;
    notificationTitle = `Alerte Budget Critique (90%) : ${alloc.name}`;
    notificationMessage = `Le budget pour ${targetLabel} a atteint ${percent.toFixed(1)}% (${spentAmount.toFixed(3)} TND dépensés sur ${alloc.allocatedAmount.toFixed(3)} TND).`;
  }
  // Check 80% threshold
  else if (percent >= 80 && !alloc.alertsTriggered.at80) {
    newAt80 = true;
    thresholdTriggered = 80;
    notificationTitle = `Alerte Budget (80%) : ${alloc.name}`;
    notificationMessage = `Le budget pour ${targetLabel} a atteint ${percent.toFixed(1)}% (${spentAmount.toFixed(3)} TND dépensés sur ${alloc.allocatedAmount.toFixed(3)} TND).`;
  }

  // If a threshold was crossed, create notification
  if (thresholdTriggered) {
    await Notification.create({
      userId: alloc.companyId,
      allocationId: alloc._id,
      title: notificationTitle,
      message: notificationMessage,
      type: NotificationType.BUDGET_ALERT,
      link: '/app/finance',
      read: false,
    });
  }

  // Update allocation document
  alloc.spentAmount = spentAmount;
  alloc.alertsTriggered = {
    at80: newAt80,
    at90: newAt90,
    at100: newAt100,
    lastAlertAt: thresholdTriggered ? new Date() : alloc.alertsTriggered.lastAlertAt,
  };
  if (percent >= 100) {
    alloc.status = 'exceeded';
  } else if (alloc.status === 'exceeded' && percent < 100) {
    alloc.status = 'active';
  }
  await alloc.save();

  return {
    triggered: !!thresholdTriggered,
    threshold: thresholdTriggered,
    consumptionPercent: percent,
    spentAmount,
  };
}
