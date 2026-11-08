import { z } from 'zod';
import { route } from '@/lib/http/route';
import { Role } from '@/lib/auth/roles';
import { listNotifications,readNotification } from '@/lib/spaces/notifications';

// Booking events of the marketplace (Rayen). Kept apart from /api/notifications, the app-wide notifications of the
// other modules: both were created at the same path on two branches.
const access=[Role.HYPERMARKET,Role.COMPANY] as const;
export const GET=route({access,summary:'List own booking notifications',response:z.array(z.object({eventId:z.string(),bookingId:z.string(),kind:z.string(),createdAt:z.date(),readAt:z.date().nullable()}))},async({user})=>listNotifications(user));
export const PATCH=route({access,summary:'Mark own booking notification read',body:z.strictObject({eventId:z.string().regex(/^[a-f0-9]{24}:\d+$/)}),response:z.object({success:z.boolean()})},async({user,body})=>readNotification(user,body.eventId));
