import { Types } from 'mongoose';
import type { Principal } from '@/lib/auth/principal';
import { HttpError } from '@/lib/http/errors';
import { Role } from '@/lib/auth/roles';
import { alertMissingCheckIns } from '@/lib/teams/alerts';
import { addDays, dayString, today } from '@/lib/teams/days';
import { Notification, NotificationType, type NotificationDoc } from '@/models/Notification';
import { TeamAssignment } from '@/models/TeamAssignment';

function toPublic(notification: NotificationDoc) {
  return {
    id: String(notification._id),
    title: notification.title,
    message: notification.message,
    type: notification.type,
    read: notification.read,
    createdAt: new Date(notification.createdAt).toISOString(),
    offerId: notification.offerId ? String(notification.offerId) : null,
    link: notification.link ?? null,
  };
}

export async function createApplicationNotification(input: {
  userId: string;
  link?: string;
  title: string;
  message: string;
  type: NotificationType;
  applicationId: string;
  offerId?: string;
}) {
  const existing = await Notification.findOne({ userId: input.userId, applicationId: input.applicationId, type: input.type }).lean();
  if (existing) return toPublic(existing);
  const notification = await Notification.create(input);
  return toPublic(notification.toObject());
}

/** "lundi 27 octobre" for a UTC day. */
const longDay = (d: Date) => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/**
 * Reminders of the promoter's team assignments starting tomorrow (or today, if they did not open the app the day
 * before). Made when the notifications are read, which the app does every few seconds: no scheduled job, and the
 * unique (user, assignment, type) index keeps one reminder per assignment however often this runs.
 */
async function remindUpcomingMissions(userId: string) {
  const now = today();
  const rows = await TeamAssignment.find(
    { promoterId: userId, cancelledAt: null, endedAt: null, startsAt: { $gte: now, $lte: addDays(now, 1) } },
    { startsAt: 1, endsAt: 1, storeName: 1, place: 1 },
  ).lean();
  await Promise.all(
    rows.map((row) => {
      const when = row.startsAt.getTime() === now.getTime() ? "aujourd'hui" : 'demain';
      const where = [row.storeName, row.place].filter(Boolean).join(', ');
      const days = dayString(row.startsAt) === dayString(row.endsAt) ? `le ${longDay(row.startsAt)}` : `du ${longDay(row.startsAt)} au ${longDay(row.endsAt)}`;
      return Notification.updateOne(
        { userId, applicationId: row._id, type: NotificationType.MISSION_REMINDER },
        {
          $setOnInsert: {
            title: `Rappel : votre mission commence ${when}`,
            message: `${where ? `Mission chez ${where}, ` : 'Mission '}${days}. Pensez à pointer votre arrivée sur place.`,
            link: '/app/missions',
            read: false,
          },
        },
        { upsert: true },
      );
    }),
  );
}

export async function listNotifications(actor: Principal) {
  if (actor.role === Role.SALES_PROMOTER) await remindUpcomingMissions(actor.id);
  if (actor.role === Role.PROJECT_MANAGER) await alertMissingCheckIns(actor.id);
  const [items, unreadCount] = await Promise.all([
    Notification.find({ userId: actor.id }).sort({ createdAt: -1 }).limit(30).lean(),
    Notification.countDocuments({ userId: actor.id, read: false }),
  ]);
  return { items: items.map(toPublic), unreadCount };
}

export async function markNotificationRead(actor: Principal, id: string) {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Not Found');
  const notification = await Notification.findOneAndUpdate(
    { _id: id, userId: actor.id },
    { $set: { read: true } },
    { returnDocument: 'after' },
  ).lean();
  if (!notification) throw new HttpError(404, 'Not Found');
  return toPublic(notification);
}
