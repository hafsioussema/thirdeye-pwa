import { createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { Notification, NotificationType } from '@/models/Notification';
import { TeamAssignment } from '@/models/TeamAssignment';
import { TeamAbsence } from '@/models/TeamAbsence';
import { TeamCheckIn } from '@/models/TeamCheckIn';
import { User } from '@/models/User';
import { isWorkDay, presenceOf, shiftOf, storeToday } from './attendance';
import { toDay } from './days';

/** One alert per assignment and day: a stable id made from both, as the record the notification is about. */
const alertId = (assignmentId: string, day: string) => new Types.ObjectId(createHash('sha1').update(`${assignmentId}|${day}`).digest('hex').slice(0, 24));

/**
 * Alerts the Project Manager when a promoter of their team has not checked in GRACE_MIN after the start of their
 * shift. Made when the PM's notifications are read (the app does it every few seconds), like the promoters' mission
 * reminders: no scheduled job, and the unique (user, record, type) index keeps one alert per promoter and day.
 * English: the PM area is English.
 */
export async function alertMissingCheckIns(pmId: string) {
  const now = new Date();
  const day = storeToday(now);
  const d = toDay(day);
  const rows = await TeamAssignment.find(
    { projectManagerId: pmId, cancelledAt: null, startsAt: { $lte: d }, endsAt: { $gte: d } },
    { promoterId: 1, storeName: 1, place: 1, shift: 1, workDays: 1 },
  ).lean().then((list) => list.filter((r) => isWorkDay(r, day))); // a day off of the mission needs no check-in
  if (!rows.length) return;
  const ids = rows.map((r) => r._id);
  // A promoter who checked in, or told the PM they could not come (the PM was notified then), needs no alert.
  const [checks, absences] = await Promise.all([TeamCheckIn.find({ assignmentId: { $in: ids }, day: d }, { assignmentId: 1 }).lean(), TeamAbsence.find({ assignmentId: { $in: ids }, day: d }, { assignmentId: 1 }).lean()]);
  const checked = new Set([...checks, ...absences].map((c) => String(c.assignmentId)));
  const missing = rows.filter((r) => !checked.has(String(r._id)) && presenceOf({ day, shift: shiftOf(r), checkedInAt: null, now }).presence === 'missing');
  if (!missing.length) return;
  const names = new Map((await User.find({ _id: { $in: missing.map((r) => r.promoterId) } }, { name: 1 }).lean()).map((u) => [String(u._id), u.name]));
  await Promise.all(
    missing.map((r) => {
      const where = [r.storeName, r.place].filter(Boolean).join(', ');
      return Notification.updateOne(
        { userId: pmId, applicationId: alertId(String(r._id), day), type: NotificationType.CHECK_IN_MISSING },
        {
          $setOnInsert: {
            title: `${names.get(String(r.promoterId)) ?? 'A promoter'} has not checked in`,
            message: `${where ? `Shift at ${where}` : 'Shift'} started at ${shiftOf(r).from}. Call them or find cover.`,
            link: '/app/missions',
            read: false,
          },
        },
        { upsert: true },
      );
    }),
  );
}
