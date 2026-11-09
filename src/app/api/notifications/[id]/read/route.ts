import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';
import { notificationResponse } from '@/lib/notifications/schemas';
import { markNotificationRead } from '@/lib/notifications/service';

export const PATCH = route(
  {
    summary: 'Mark a notification as read',
    access: [Role.PROJECT_MANAGER, Role.SALES_PROMOTER, Role.COMPANY, Role.ADMIN],
    params: idParams,
    response: notificationResponse,
  },
  async ({ user, params }) => markNotificationRead(user, params.id),
);
