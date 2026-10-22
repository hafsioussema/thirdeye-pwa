import { z } from 'zod';
import { NotificationType } from '@/models/Notification';

export const notificationResponse = z.object({
  id: z.string(),
  title: z.string(),
  message: z.string(),
  type: z.enum([NotificationType.NEW_APPLICATION, NotificationType.OFFER_ACCEPTED, NotificationType.OFFER_REJECTED]),
  read: z.boolean(),
  createdAt: z.string(),
  offerId: z.string().nullable(),
});

export const notificationListResponse = z.object({
  items: z.array(notificationResponse),
  unreadCount: z.number(),
});
