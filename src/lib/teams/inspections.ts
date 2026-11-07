// Store inspections: what a Project Manager checked at each stand during the round in the 3D store (README 6.4).
import { notifyInspection } from './notices';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { StoreInspection, type StoreInspectionDoc } from '@/models/StoreInspection';
import { TeamAssignment } from '@/models/TeamAssignment';
import { User } from '@/models/User';
import { isWorkDay } from './attendance';
import { addDays, dayString, today } from './days';
import { standKey } from './map';
import type { CHECK_ITEMS, Inspection } from './schemas';
import { scopeFor } from './service';

/** How far back the reports go. */
const REPORT_DAYS = 60;
/** A store still counts as the PM's for this long after its last assignment ended. */
const RECENT_DAYS = 14;

type CheckValue = 'ok' | 'issue' | null;
type Body = {
  storeName: string;
  location: { lat: number; lng: number };
  stands: { place: string | null; checks: Record<(typeof CHECK_ITEMS)[number], CheckValue>; note?: string; promoters?: { id: string; value: CheckValue }[] }[];
};

/** The stand's "there and in uniform" from its people: an issue if anyone has one, ok once everyone is ok. */
export function promoterSummary(values: CheckValue[]): CheckValue {
  if (values.includes('issue')) return 'issue';
  return values.length && values.every((v) => v === 'ok') ? 'ok' : null;
}

const sameStore = (b: Pick<Body, 'storeName' | 'location'>) => ({ storeName: b.storeName, 'location.lat': b.location.lat, 'location.lng': b.location.lng });

/**
 * Saves today's inspection of one of the caller's stores (again the same day: it is updated). The store must be one
 * of the caller's (a current or recent assignment there), or it does not exist for them (404). Who worked on each stand
 * comes from the caller's own assignments of the day, never from the request.
 */
export async function saveInspection(pm: Principal, b: Body) {
  const day = today();
  const rows = await TeamAssignment.find({ $and: [scopeFor(pm), sameStore(b), { cancelledAt: null, endsAt: { $gte: addDays(day, -RECENT_DAYS) } }] }, { place: 1, promoterId: 1, startsAt: 1, endsAt: 1, workDays: 1 }).lean();
  if (!rows.length) throw new HttpError(404, 'Not Found');
  const working = rows.filter((r) => r.startsAt <= day && r.endsAt >= day && isWorkDay(r, dayString(day)));
  const stands = b.stands.map((s) => {
    const promoterIds = working.filter((r) => standKey(r.place) === standKey(s.place)).map((r) => r.promoterId);
    // Person by person: only people really on that stand today are kept, whatever the request says.
    const on = new Set(promoterIds.map(String));
    const promoterChecks = s.promoters?.filter((p) => on.has(p.id)).map((p) => ({ promoterId: p.id, value: p.value }));
    return {
      place: s.place,
      checks: promoterChecks ? { ...s.checks, promoter: promoterSummary(promoterChecks.map((p) => p.value)) } : s.checks,
      ...(s.note ? { note: s.note } : {}),
      promoterIds,
      ...(promoterChecks && { promoterChecks }),
    };
  });
  const doc = await StoreInspection.findOneAndUpdate(
    { $and: [scopeFor(pm), sameStore(b), { day }] },
    // The owner, store and day of a new inspection come from the filter (upsert); only the author is added.
    { $set: { stands, visitedAt: new Date() }, $setOnInsert: { createdBy: pm.id } },
    { upsert: true, returnDocument: 'after', runValidators: true },
  ).lean();
  audit('team.inspection_saved', { actorId: pm.id, inspectionId: String(doc!._id), stands: stands.length });
  // Promoters on a stand with issues get the result on their phone, with what to fix.
  await notifyInspection(String(doc!._id), b.storeName, stands.map((s) => ({ ...s, promoterChecks: s.promoterChecks?.map((p) => ({ promoterId: String(p.promoterId), value: p.value })) }))).catch(() => {});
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
    const stands = r.stands.map((s) => {
      const own = new Map((s.promoterChecks ?? []).map((p) => [String(p.promoterId), p.value ?? null]));
      return {
        place: s.place ?? null,
        checks: { stand: s.checks?.stand ?? null, stock: s.checks?.stock ?? null, signage: s.checks?.signage ?? null, promoter: s.checks?.promoter ?? null },
        note: s.note ?? null,
        promoters: s.promoterIds.map(String).filter((id) => names.has(id)).map((id) => ({ id, name: names.get(id)!, check: own.get(id) ?? null })),
        perPerson: Boolean(s.promoterChecks?.length),
      };
    });
    return {
      id: String(r._id),
      day: dayString(r.day),
      visitedAt: r.visitedAt.toISOString(),
      storeName: r.storeName,
      location: { lat: r.location.lat, lng: r.location.lng },
      stands: stands.map(({ perPerson: _, ...s }) => s),
      // Checked one by one, each promoter with an issue counts; otherwise the stand's single "promoter" item does.
      issues: stands.reduce(
        (n, s) =>
          n +
          (['stand', 'stock', 'signage'] as const).filter((k) => s.checks[k] === 'issue').length +
          (s.perPerson ? s.promoters.filter((p) => p.check === 'issue').length : s.checks.promoter === 'issue' ? 1 : 0),
        0,
      ),
    };
  });
}

export type CheckableStore = {
  key: string;
  name: string;
  location: { lat: number; lng: number };
  stands: { key: string; place: string | null; promoters: { id: string; name: string; check: CheckValue }[]; checks: Inspection['stands'][number]['checks']; note: string }[];
  /** A check was already saved for this store today (it is updated, not added). */
  saved: boolean;
};

/**
 * The stores the PM can check today, without the 3D walk: those where their team works today, each stand with who is
 * on it, and what was already checked today (from the walk or this form), so a visit can be finished later.
 */
export async function checkableStores(pm: Principal): Promise<CheckableStore[]> {
  const day = today();
  const rows = await TeamAssignment.find(
    { $and: [scopeFor(pm), { cancelledAt: null, startsAt: { $lte: day }, endsAt: { $gte: day }, storeName: { $ne: null }, 'location.lat': { $exists: true } }] },
    { storeName: 1, location: 1, place: 1, promoterId: 1, workDays: 1 },
  ).lean().then((list) => list.filter((r) => isWorkDay(r, dayString(day)))); // not on a day off of the mission
  if (!rows.length) return [];
  const [people, saved] = await Promise.all([
    User.find({ _id: { $in: rows.map((r) => r.promoterId) } }, { name: 1 }).lean(),
    StoreInspection.find({ $and: [scopeFor(pm), { day }] }).lean(),
  ]);
  const names = new Map(people.map((p) => [String(p._id), p.name]));
  const stores = new Map<string, CheckableStore>();
  for (const r of rows) {
    if (!r.storeName || !r.location) continue;
    const key = `${r.storeName}|${r.location.lat}|${r.location.lng}`;
    const s = stores.get(key) ?? { key, name: r.storeName, location: { lat: r.location.lat, lng: r.location.lng }, stands: [], saved: false };
    stores.set(key, s);
    const sk = standKey(r.place);
    const stand = s.stands.find((x) => x.key === sk) ?? { key: sk, place: r.place ?? null, promoters: [], checks: { stand: null, stock: null, signage: null, promoter: null }, note: '' };
    if (!s.stands.includes(stand)) s.stands.push(stand);
    const n = names.get(String(r.promoterId));
    if (n && !stand.promoters.some((p) => p.id === String(r.promoterId))) stand.promoters.push({ id: String(r.promoterId), name: n, check: null });
  }
  for (const v of saved) {
    const s = stores.get(`${v.storeName}|${v.location.lat}|${v.location.lng}`);
    if (!s) continue;
    s.saved = true;
    for (const st of v.stands) {
      const stand = s.stands.find((x) => x.key === standKey(st.place));
      if (!stand) continue;
      stand.checks = { stand: st.checks?.stand ?? null, stock: st.checks?.stock ?? null, signage: st.checks?.signage ?? null, promoter: st.checks?.promoter ?? null };
      stand.note = st.note ?? '';
      for (const pc of st.promoterChecks ?? []) {
        const p = stand.promoters.find((x) => x.id === String(pc.promoterId));
        if (p) p.check = pc.value ?? null;
      }
    }
  }
  return [...stores.values()].sort((a, b) => a.name.localeCompare(b.name));
}
