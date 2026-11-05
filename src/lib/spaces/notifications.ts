import { Types } from 'mongoose';
import { Booking, type BookingDoc, type BookingNotification } from '@/models/Booking';
import type { Principal } from '@/lib/auth/principal';
import { HttpError } from '@/lib/http/errors';
/** The notification and state transition share one MongoDB document write. No delivery job can be lost or repeated. */
export function appendNotification(booking: BookingDoc, recipientId: Types.ObjectId, kind: BookingNotification['kind']) {
 const eventId=`${booking._id}:${booking.negotiation.length}`;
 booking.notifications??=[];
 if(!booking.notifications.some(n=>n.eventId===eventId))booking.notifications.push({eventId,recipientId,kind,createdAt:new Date(),readAt:null});
}
export async function listNotifications(user: Principal) {
 const recipientId=new Types.ObjectId(user.id);
 return Booking.aggregate([
  {$match:{'notifications.recipientId':recipientId}},{$unwind:'$notifications'},{$match:{'notifications.recipientId':recipientId}},
  {$sort:{'notifications.createdAt':-1,'notifications.eventId':1}},
  {$group:{_id:'$notifications.eventId',notification:{$first:'$notifications'},bookingId:{$first:'$_id'}}},
  {$sort:{'notification.createdAt':-1,_id:1}},{$limit:100},
  {$project:{_id:0,eventId:'$_id',bookingId:{$toString:'$bookingId'},kind:'$notification.kind',createdAt:'$notification.createdAt',readAt:'$notification.readAt'}}
 ]);
}
export async function readNotification(user: Principal,eventId:string) {
 const recipientId=new Types.ObjectId(user.id);
 const result=await Booking.updateOne({notifications:{$elemMatch:{eventId,recipientId}}},{$set:{'notifications.$[event].readAt':new Date()}},{arrayFilters:[{'event.eventId':eventId,'event.recipientId':recipientId}]});
 if(!result.matchedCount)throw new HttpError(404,'Notification introuvable');
 return {success:true};
}
