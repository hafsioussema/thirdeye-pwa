import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { notificationListResponse } from '@/lib/notifications/schemas';
import { listNotifications } from '@/lib/notifications/service';

export const GET = route(
  {
    summary: 'List notifications',
    description: 'List the current user notifications and unread count.',
    access: [Role.PROJECT_MANAGER, Role.SALES_PROMOTER, Role.COMPANY, Role.ADMIN],
    response: notificationListResponse,
  },
  async ({ user }) => listNotifications(user),
);
