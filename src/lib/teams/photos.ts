import type { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { Role } from '../auth/roles';
import { HttpError } from '../http/errors';
import { TeamAssignment } from '@/models/TeamAssignment';
import { TeamCheckIn } from '@/models/TeamCheckIn';
import { TeamPhoto } from '@/models/TeamPhoto';
import { storeToday } from './attendance';
import { toDay } from './days';

/** At most this many photos per assignment and day, each at most this big once decoded. */
export const MAX_PHOTOS = 3;
export const MAX_PHOTO_BYTES = 800_000;

/**
 * The promoter adds a photo of their stand today: their own assignment, a day they checked in, a real JPEG (checked
 * from its bytes, not its name), small, MAX_PHOTOS a day. Returns its id.
 */
export async function addPhoto(sp: Principal, b: { assignmentId: string; image: string }) {
  const row = await TeamAssignment.findOne({ _id: b.assignmentId, promoterId: sp.id, cancelledAt: null }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  const day = toDay(storeToday());
  if (row.startsAt > day || row.endsAt < day) throw new HttpError(409, 'This mission is not today', 'NOT_TODAY');
  if (!(await TeamCheckIn.exists({ assignmentId: row._id, day }))) throw new HttpError(409, 'Check in first', 'NOT_CHECKED_IN');

  const data = Buffer.from(b.image.replace(/^data:image\/jpeg;base64,/, ''), 'base64');
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) throw new HttpError(400, 'image: must be a JPEG');
  if (data.length > MAX_PHOTO_BYTES) throw new HttpError(413, 'image: too large');
  if ((await TeamPhoto.countDocuments({ assignmentId: row._id, day })) >= MAX_PHOTOS) throw new HttpError(409, `${MAX_PHOTOS} photos a day at most`, 'TOO_MANY_PHOTOS');

  const photo = await TeamPhoto.create({ assignmentId: row._id, projectManagerId: row.projectManagerId, promoterId: row.promoterId, day, data, size: data.length });
  audit('team.photo_added', { actorId: sp.id, assignmentId: String(row._id), photoId: String(photo._id), size: data.length });
  return { id: String(photo._id), at: photo.createdAt.toISOString() };
}

/** The photo itself, for the promoter who took it or their project manager; 404 for anyone else. */
export async function photoOf(user: Principal, id: string) {
  const who = user.role === Role.PROJECT_MANAGER ? { projectManagerId: user.id } : { promoterId: user.id };
  const photo = await TeamPhoto.findOne({ _id: id, ...who }, { data: 1 }).lean();
  if (!photo) throw new HttpError(404, 'Not Found');
  return Buffer.from(photo.data.buffer ?? photo.data);
}

/** The promoter removes a photo they took today (a wrong shot). */
export async function removePhoto(sp: Principal, id: string) {
  const done = await TeamPhoto.deleteOne({ _id: id, promoterId: sp.id, day: toDay(storeToday()) });
  if (!done.deletedCount) throw new HttpError(404, 'Not Found');
  audit('team.photo_removed', { actorId: sp.id, photoId: id });
  return { id };
}

/** Photo ids and times of these assignments on these days, by "assignmentId|day" (no image data). */
export async function photosOf(ids: Types.ObjectId[], range: { from: Date; to: Date }) {
  const rows = await TeamPhoto.find({ assignmentId: { $in: ids }, day: { $gte: range.from, $lte: range.to } }, { assignmentId: 1, day: 1, createdAt: 1 }).sort({ createdAt: 1 }).lean();
  const map = new Map<string, { id: string; at: string }[]>();
  for (const p of rows) {
    const key = `${p.assignmentId}|${p.day.toISOString().slice(0, 10)}`;
    map.set(key, [...(map.get(key) ?? []), { id: String(p._id), at: p.createdAt.toISOString() }]);
  }
  return map;
}
