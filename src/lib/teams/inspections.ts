// Store inspections: what a Project Manager checked at each stand during the round in the 3D store (README 6.4).
import { notifyInspection } from './notices';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { StoreInspection, type StoreInspectionDoc } from '@/models/StoreInspection';
import { TeamAssignment } from '@/models/TeamAssignment';
import { User } from '@/models/User';
import { addDays, dayString, today } from './days';
import { standKey } from './map';
import type { CHECK_ITEMS, Inspection } from './schemas';
import { scopeFor } from './service';

/** How far back the reports go. */
const REPORT_DAYS = 60;
/** A store still counts as the PM's for this long after its last assignment ended. */
const RECENT_DAYS = 14;

type Body = {
  storeName: string;
  location: { lat: number; lng: number };
  stands: { place: string | null; checks: Record<(typeof CHECK_ITEMS)[number], 'ok' | 'issue' | null>; note?: string }[];
};

const sameStore = (b: Pick<Body, 'storeName' | 'location'>) => ({ storeName: b.storeName, 'location.lat': b.location.lat, 'location.lng': b.location.lng });

/**
 * Saves today's inspection of one of the caller's stores (again the same day: it is updated). The store must be one
 * of the caller's (a current or recent assignment there), or it does not exist for them (404). Who worked on each stand
 * comes from the caller's own assignments of the day, never from the request.
 */
export async function saveInspection(pm: Principal, b: Body) {
  const day = today();
  const rows = await TeamAssignment.find({ $and: [scopeFor(pm), sameStore(b), { cancelledAt: null, endsAt: { $gte: addDays(day, -RECENT_DAYS) } }] }, { place: 1, promoterId: 1, startsAt: 1, endsAt: 1 }).lean();
  if (!rows.length) throw new HttpError(404, 'Not Found');
  const working = rows.filter((r) => r.startsAt <= day && r.endsAt >= day);
  const stands = b.stands.map((s) => ({
    place: s.place,
    checks: s.checks,
    ...(s.note ? { note: s.note } : {}),
    promoterIds: working.filter((r) => standKey(r.place) === standKey(s.place)).map((r) => r.promoterId),
  }));
  const doc = await StoreInspection.findOneAndUpdate(
    { $and: [scopeFor(pm), sameStore(b), { day }] },
    // The owner, store and day of a new inspection come from the filter (upsert); only the author is added.
    { $set: { stands, visitedAt: new Date() }, $setOnInsert: { createdBy: pm.id } },
    { upsert: true, returnDocument: 'after', runValidators: true },
  ).lean();
  audit('team.inspection_saved', { actorId: pm.id, inspectionId: String(doc!._id), stands: stands.length });
  // Promoters on a stand with issues get the result on their phone, with what to fix.
  await notifyInspection(String(doc!._id), b.storeName, stands).catch(() => {});
  return (await toInspections([doc!]))[0];
}

/** The caller's inspections of the last weeks, latest first. Only their own. */
export async function listInspections(pm: Principal) {
  const rows = await StoreInspection.find({ $and: [scopeFor(pm), { day: { $gte: addDays(today(), -REPORT_DAYS) } }] }).sort({ day: -1, visitedAt: -1 }).limit(200).lean();
  return toInspections(rows);
}

/** Rows + promoter names in two queries. Names only: no contact details in reports. */
async function toInspections(rows: StoreInspectionDoc[]): Promise<Inspection[]> {
  const ids = [...new Set(rows.flatMap((r) => r.stands.flatMap((s) => s.promoterIds.map(String))))];
  const people = ids.length ? await User.find({ _id: { $in: ids } }, { name: 1 }).lean() : [];
  const names = new Map(people.map((p) => [String(p._id), p.name]));
  return rows.map((r) => {
    const stands = r.stands.map((s) => ({
      place: s.place ?? null,
      checks: { stand: s.checks?.stand ?? null, stock: s.checks?.stock ?? null, signage: s.checks?.signage ?? null, promoter: s.checks?.promoter ?? null },
      note: s.note ?? null,
      promoters: s.promoterIds.map(String).filter((id) => names.has(id)).map((id) => ({ id, name: names.get(id)! })),
    }));
    return {
      id: String(r._id),
      day: dayString(r.day),
      visitedAt: r.visitedAt.toISOString(),
      storeName: r.storeName,
      location: { lat: r.location.lat, lng: r.location.lng },
      stands,
      issues: stands.reduce((n, s) => n + Object.values(s.checks).filter((v) => v === 'issue').length, 0),
    };
  });
}
