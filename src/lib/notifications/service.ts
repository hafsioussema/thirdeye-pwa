import { Types } from 'mongoose';
import type { Principal } from '@/lib/auth/principal';
import { HttpError } from '@/lib/http/errors';
import { Notification, type NotificationDoc, type NotificationType } from '@/models/Notification';

function toPublic(notification: NotificationDoc) {
  return {
    id: String(notification._id),
    title: notification.title,
    message: notification.message,
    type: notification.type,
    read: notification.read,
    createdAt: new Date(notification.createdAt).toISOString(),
    offerId: notification.offerId ? String(notification.offerId) : null,
  };
}

export async function createApplicationNotification(input: {
  userId: string;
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

export async function listNotifications(actor: Principal) {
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
