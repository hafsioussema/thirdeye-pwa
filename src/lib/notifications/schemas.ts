import { z } from 'zod';
import { NotificationType } from '@/models/Notification';

export const notificationResponse = z.object({
  id: z.string(),
  title: z.string(),
  message: z.string(),
  type: z.enum(Object.values(NotificationType) as [NotificationType, ...NotificationType[]]),
  read: z.boolean(),
  createdAt: z.string(),
  offerId: z.string().nullable(),
  link: z.string().nullable().describe('Where a click goes when the notification is not about an offer'),
});

export const notificationListResponse = z.object({
  items: z.array(notificationResponse),
  unreadCount: z.number(),
});
