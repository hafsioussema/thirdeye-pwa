import type { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { Evaluation } from '@/models/Evaluation';
import { ProfessionalProfile } from '@/models/ProfessionalProfile';
import { StoreInspection } from '@/models/StoreInspection';
import { TeamAbsence, type TeamAbsenceDoc } from '@/models/TeamAbsence';
import { TeamAssignment, type TeamAssignmentDoc } from '@/models/TeamAssignment';
import { TeamCheckIn, type TeamCheckInDoc } from '@/models/TeamCheckIn';
import { User } from '@/models/User';
import {
  checkInWindow,
  countPresence,
  goalsOf,
  daysWithin,
  onSiteOf,
  type Presence,
  PRESENCE_ORDER,
  PRESENCES,
  presenceOf,
  isWorkDay,
  OFFLINE_AFTER_MIN,
  OFFLINE_MAX_MIN,
  shiftOf,
  storeTime,
  storeToday,
  workedMin,
} from './attendance';
import { addDays, dayString, toDay } from './days';
import { flatPlan } from '@/components/teams/map/store-floor';
import { listStores } from '../stores/service';
import { distanceKm, type MapStore, nextDays, standKey, storeKeyOf, storesOnDay } from './map';
import { reportsOfDay } from './day-reports';
import type { TeamCopy } from './offline-copy';
import { hoursRecords } from './hours';
import { paidMin } from './hours-rules';
import { TeamHoursFix } from '@/models/TeamHoursFix';
import { weekStartOf } from './week';
import { photosOf } from './photos';
import { notifyAbsence, notifyOffSite } from './notices';
import type { AbsenceBody, AttendanceReport, AttendanceRow, CheckInBody, DayAttendance, Indicators, MemberDetail, Mission, MyHistory } from './schemas';
import { listMyTeam, scopeFor, toMembers } from './service';

/** How far back the member page's "recent days" go, and the dashboard's attendance rate and the promoter's history. */
const RECENT_DAYS = 14;
const RATE_DAYS = 30;

const checkInOf = (c: TeamCheckInDoc | undefined) =>
  c ? { at: c.at.toISOString(), leftAt: c.leftAt?.toISOString() ?? null, workedMin: workedMin(c), offline: Boolean(c.offline), onSite: c.onSite ?? null, distanceM: c.distanceM ?? null } : null;
const absenceOf = (a: TeamAbsenceDoc | undefined) => (a ? { reason: a.reason, note: a.note ?? null, at: a.createdAt.toISOString() } : null);

/** Check-ins, reported absences and the PM's hours corrections of these assignments, each by "assignmentId|day". */
async function recordsOf(ids: Types.ObjectId[], range?: { from: Date; to: Date }) {
  const q = { assignmentId: { $in: ids }, ...(range && { day: { $gte: range.from, $lte: range.to } }) };
  const [checks, absences, fixes] = await Promise.all([TeamCheckIn.find(q).lean(), TeamAbsence.find(q).lean(), TeamHoursFix.find(q, { assignmentId: 1, day: 1, workedMin: 1 }).lean()]);
  const key = (r: { assignmentId: Types.ObjectId; day: Date }) => `${r.assignmentId}|${dayString(r.day)}`;
  return { checks: new Map(checks.map((c) => [key(c), c])), absences: new Map(absences.map((a) => [key(a), a])), fixes: new Map(fixes.map((f) => [key(f), f.workedMin])) };
}

const emptyCounts = () => Object.fromEntries(PRESENCES.map((p) => [p, 0])) as Record<Presence, number>;

// ---------------------------------------------------------------------------------------------------------------
// The promoter's side: their missions, check-in and check-out, absences, history.

/** The promoter's missions: today's (with their check-in or reported absence) and the next 7 days. Only their own. */
export async function myMissions(sp: Principal): Promise<{ day: string; today: Mission[]; upcoming: Mission[] }> {
  const now = new Date();
  const day = storeToday(now);
  const d = toDay(day);
  const rows = await TeamAssignment.find({ promoterId: sp.id, cancelledAt: null, endsAt: { $gte: d }, startsAt: { $lte: addDays(d, 7) } })
    .sort({ startsAt: 1 })
    .limit(20)
    .lean();
  // Their project manager's name and phone: the promoter calls them when something goes wrong.
  const managers = new Map((await User.find({ _id: { $in: rows.map((r) => r.projectManagerId) } }, { name: 1, phone: 1 }).lean()).map((u) => [String(u._id), u]));
  const { checks, absences } = await recordsOf(rows.map((r) => r._id), { from: d, to: addDays(d, 7) });
  // Today's missions: started, and today is one of their work days (a day off has no check-in).
  const todays = rows.filter((r) => r.startsAt <= d && isWorkDay(r, day));
  const [plans, photos] = await Promise.all([
    Promise.all(todays.map(async (r) => [String(r._id), await standPlan(sp, r, day)] as const)).then((x) => new Map(x)),
    photosOf(todays.map((r) => r._id), { from: d, to: d }),
  ]);
  const mission = (r: TeamAssignmentDoc, isToday: boolean): Mission => {
    const shift = shiftOf(r);
    const c = isToday ? checks.get(`${r._id}|${day}`) : undefined;
    const a = isToday ? absences.get(`${r._id}|${day}`) : undefined;
    const p = isToday ? presenceOf({ day, shift, checkedInAt: c?.at ?? null, now, reported: Boolean(a) }) : null;
    const pm = managers.get(String(r.projectManagerId));
    return {
      id: String(r._id),
      startsAt: dayString(r.startsAt),
      endsAt: dayString(r.endsAt),
      storeName: r.storeName ?? null,
      place: r.place ?? null,
      location: r.location ? { lat: r.location.lat, lng: r.location.lng } : null,
      shift,
      workDays: r.workDays?.length ? r.workDays : null,
      projectManager: { name: pm?.name ?? '', phone: pm?.phone ?? null },
      goals: goalsOf(r),
      photos: isToday ? (photos.get(`${r._id}|${day}`) ?? []) : [],
      presence: p?.presence ?? null,
      lateMin: p?.lateMin ?? 0,
      window: isToday && !c ? checkInWindow(shift, now) : null,
      checkIn: checkInOf(c),
      absence: absenceOf(a),
      reportedDays: [...absences.values()].filter((x) => String(x.assignmentId) === String(r._id)).map((x) => dayString(x.day)).sort(),
      plan: isToday ? (plans.get(String(r._id)) ?? null) : null,
    };
  };
  return { day, today: todays.map((r) => mission(r, true)), upcoming: rows.filter((r) => r.endsAt > d).map((r) => mission(r, false)) }; // days after today, ongoing ones too
}

/**
 * When a check-in or check-out happened: now, or the phone's time when it was taken without a network and sent later
 * (never in the future, at most OFFLINE_MAX_MIN ago). `offline` when it arrives late enough to say so.
 */
function whenOf(at: string | undefined) {
  const now = new Date();
  if (!at) return { when: now, offline: false };
  const when = new Date(at);
  if (when.getTime() > now.getTime() + 60_000) throw new HttpError(400, 'at: must not be in the future');
  if (now.getTime() - when.getTime() > OFFLINE_MAX_MIN * 60_000) throw new HttpError(400, 'at: too old to be sent now');
  return { when: when > now ? now : when, offline: now.getTime() - when.getTime() > OFFLINE_AFTER_MIN * 60_000 };
}

/**
 * Where the promoter's stand is in the store, as their project manager placed it: the PM's plan of that store on that
 * day (their team there and the shared catalog's stands), seen from the entrance. Stand names and how many people are
 * on each; no colleague's name. Null for a mission without a pin.
 */
async function standPlan(sp: Principal, row: TeamAssignmentDoc, day: string) {
  if (!row.location || !row.storeName) return null;
  const at = { storeName: row.storeName, 'location.lat': row.location.lat, 'location.lng': row.location.lng };
  const [team, catalog] = await Promise.all([
    TeamAssignment.find({ projectManagerId: row.projectManagerId, ...at, cancelledAt: null, endsAt: { $gte: toDay(day) } }).limit(100).lean(),
    listStores(sp),
  ]);
  const key = storeKeyOf(row.storeName, row.location);
  const members = await toMembers(team);
  const store: MapStore =
    storesOnDay(members, day, catalog.filter((c) => c.key === key)).stores.find((s) => s.key === key) ??
    { key, name: row.storeName, lat: row.location.lat, lng: row.location.lng, footprint: row.footprint ?? null, members: [], places: [], uncovered: false };
  // The stand stays on the plan even on a day its promoter is away (reported absent).
  if (!store.places.some((p) => standKey(p.place) === standKey(row.place))) store.places.push({ id: String(row._id), place: row.place ?? null, spot: row.floorSpot ?? null });
  const round = (v: number) => Math.round(v * 10) / 10;
  const p = flatPlan(store, standKey(row.place));
  return {
    outline: p.outline.map((x) => ({ a: round(x.a), b: round(x.b) })),
    extent: { minA: round(p.extent.minA), maxA: round(p.extent.maxA), minB: round(p.extent.minB), maxB: round(p.extent.maxB) },
    shelves: p.shelves.map((s) => ({ a: round(s.a), b: round(s.b), w: round(s.w), d: round(s.d) })),
    size: round(p.size),
    stands: p.stands.map((s) => ({ key: s.key, place: s.place, mine: s.mine, people: s.people, a: round(s.a), b: round(s.b) })),
  };
}

/** The promoter's own assignment, not cancelled, or 404 (someone else's simply does not exist for them). */
async function ownAssignment(sp: Principal, id: string) {
  const row = await TeamAssignment.findOne({ _id: id, promoterId: sp.id, cancelledAt: null }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  return row;
}

/**
 * The promoter checks in on today's day of their assignment: from OPENS_BEFORE_MIN before the shift to its end, once
 * per day. Only the distance to the stand's pin is kept, never the position. 404 for anyone else's assignment.
 */
export async function checkIn(sp: Principal, b: CheckInBody) {
  const row = await ownAssignment(sp, b.assignmentId);
  // Taken offline: the day, the window and lateness are those of the moment it was taken on the phone.
  const { when: now, offline } = whenOf(b.at);
  const day = storeToday(now);
  const d = toDay(day);
  if (row.startsAt > d || row.endsAt < d || !isWorkDay(row, day)) throw new HttpError(409, 'This mission is not today', 'NOT_TODAY');
  const shift = shiftOf(row);
  const window = checkInWindow(shift, now);
  if (window === 'early') throw new HttpError(409, `Check-in opens 2 hours before ${shift.from}`, 'TOO_EARLY');
  if (window === 'closed') throw new HttpError(409, `The shift ended at ${shift.to}`, 'SHIFT_OVER');

  const distanceM = b.position && row.location ? Math.round(distanceKm(row.location, b.position) * 1000) : null;
  const accuracyM = b.position ? Math.round(b.position.accuracy) : null;
  const onSite = onSiteOf(distanceM, accuracyM);
  let created;
  try {
    created = await TeamCheckIn.create({ assignmentId: row._id, projectManagerId: row.projectManagerId, promoterId: row.promoterId, day: d, at: now, distanceM, accuracyM, onSite, ...(offline && { offline }) });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw new HttpError(409, 'Already checked in today', 'ALREADY_CHECKED_IN');
    throw e;
  }
  // Came after all: a reported absence for today no longer stands.
  await TeamAbsence.deleteOne({ assignmentId: row._id, day: d });
  const { presence, lateMin } = presenceOf({ day, shift, checkedInAt: now, now });
  audit('team.checked_in', { actorId: sp.id, assignmentId: String(row._id), presence, onSite, offline });
  // Far from the stand: accepted (GPS is often poor indoors), but the project manager is told at once.
  if (onSite === false && distanceM !== null) await notifyOffSite(row, day, distanceM, storeTime(now)).catch(() => {});
  return { assignmentId: String(row._id), day, presence, lateMin, checkIn: checkInOf(created.toObject())! };
}

/** The promoter leaves at the end of the day: the time worked is what the PM sees and evaluates. Once a day. */
export async function checkOut(sp: Principal, assignmentId: string, at?: string) {
  const row = await ownAssignment(sp, assignmentId);
  const { when, offline } = whenOf(at);
  const day = storeToday(when);
  // Never before the arrival (a phone clock a little off).
  const done = await TeamCheckIn.findOneAndUpdate(
    { assignmentId: row._id, day: toDay(day), leftAt: null, at: { $lte: when } },
    { $set: { leftAt: when, ...(offline && { offline }) } },
    { returnDocument: 'after' },
  ).lean();
  if (!done) {
    const checked = await TeamCheckIn.exists({ assignmentId: row._id, day: toDay(day) });
    throw checked ? new HttpError(409, 'Already checked out today', 'ALREADY_CHECKED_OUT') : new HttpError(409, 'Check in first', 'NOT_CHECKED_IN');
  }
  audit('team.checked_out', { actorId: sp.id, assignmentId: String(row._id), workedMin: workedMin(done) });
  return { assignmentId: String(row._id), day, checkIn: checkInOf(done)! };
}

/**
 * The promoter cannot come on a day of their mission (today or later, not after checking in): the project manager is
 * told at once, with the reason, and finds cover. Once per day (409 `ALREADY_REPORTED`).
 */
export async function reportAbsence(sp: Principal, b: AbsenceBody) {
  const row = await ownAssignment(sp, b.assignmentId);
  const day = toDay(b.day);
  if (b.day < storeToday()) throw new HttpError(400, 'day: must be today or later');
  if (day < row.startsAt || day > row.endsAt || !isWorkDay(row, b.day)) throw new HttpError(400, 'day: must be a working day of the mission');
  if (await TeamCheckIn.exists({ assignmentId: row._id, day })) throw new HttpError(409, 'Already checked in that day', 'ALREADY_CHECKED_IN');
  let created;
  try {
    created = await TeamAbsence.create({ assignmentId: row._id, projectManagerId: row.projectManagerId, promoterId: row.promoterId, day, reason: b.reason, note: b.note });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw new HttpError(409, 'Already reported for that day', 'ALREADY_REPORTED');
    throw e;
  }
  audit('team.absence_reported', { actorId: sp.id, assignmentId: String(row._id), day: b.day, reason: b.reason });
  await notifyAbsence(row, b.day, b.reason, b.note).catch(() => {});
  return { assignmentId: String(row._id), day: b.day, absence: absenceOf(created.toObject())! };
}

/** Each working day of these assignments in [from, to], with its presence. Cancelled assignments have none. */
async function presenceDays(rows: TeamAssignmentDoc[], from: string, to: string) {
  const { checks, absences, fixes } = await recordsOf(rows.map((r) => r._id), { from: toDay(from), to: toDay(to) });
  const now = new Date();
  return rows.flatMap((r) => {
    if (r.cancelledAt) return [];
    const shift = shiftOf(r);
    return daysWithin({ startsAt: dayString(r.startsAt), endsAt: dayString(r.endsAt), workDays: r.workDays }, from, to).map((day) => {
      const c = checks.get(`${r._id}|${day}`);
      const a = absences.get(`${r._id}|${day}`);
      const checkIn = checkInOf(c);
      // The hours that count: the PM's correction when there is one (the Hours tab, the summary and here agree).
      const paid = paidMin(checkIn?.workedMin ?? null, fixes.get(`${r._id}|${day}`));
      return { row: r, day, ...presenceOf({ day, shift, checkedInAt: c?.at ?? null, now, reported: Boolean(a) }), checkIn, absence: absenceOf(a), paidMin: paid };
    });
  });
}

/** The promoter's own record over the last 30 days and their evaluations: what their project managers see of them. */
export async function myHistory(sp: Principal): Promise<MyHistory> {
  const day = storeToday();
  const from = dayString(addDays(toDay(day), -(RATE_DAYS - 1)));
  const [rows, profile, evaluations] = await Promise.all([
    TeamAssignment.find({ promoterId: sp.id, cancelledAt: null, startsAt: { $lte: toDay(day) }, endsAt: { $gte: toDay(from) } }).limit(200).lean(),
    ProfessionalProfile.findOne({ userId: sp.id }, { careerLevel: 1, stats: 1 }).lean(),
    Evaluation.find({ promoterId: sp.id }, { assignmentId: 1, rating: 1, attended: 1, comment: 1, createdAt: 1 }).sort({ createdAt: -1 }).limit(5).lean(),
  ]);
  const days = (await presenceDays(rows, from, day)).filter((x) => x.presence !== 'upcoming' && x.presence !== 'due');
  const evaluated = new Map((await TeamAssignment.find({ _id: { $in: evaluations.map((e) => e.assignmentId) } }, { storeName: 1, startsAt: 1, endsAt: 1 }).lean()).map((r) => [String(r._id), r]));
  return {
    from,
    to: day,
    counts: countPresence(days.map((x) => x.presence)),
    workedMin: days.reduce((n, x) => n + x.paidMin, 0),
    careerLevel: profile?.careerLevel ?? null,
    ratingAvg: profile?.stats?.ratingCount ? (profile.stats.ratingAvg ?? null) : null,
    days: days
      .sort((a, b) => b.day.localeCompare(a.day))
      .slice(0, RECENT_DAYS)
      .map((x) => ({ day: x.day, storeName: x.row.storeName ?? null, presence: x.presence, lateMin: x.lateMin, checkIn: x.checkIn })),
    evaluations: evaluations.map((e) => {
      const r = evaluated.get(String(e.assignmentId));
      return { rating: e.rating, attended: e.attended, comment: e.comment ?? null, storeName: r?.storeName ?? null, startsAt: r ? dayString(r.startsAt) : null, endsAt: r ? dayString(r.endsAt) : null };
    }),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The Project Manager's side. Every query ANDs scopeFor(pm).

/** Who works on `day` in the caller's team and whether they checked in: not checked in first, then reported, late... */
export async function dayAttendance(pm: Principal, day = storeToday()): Promise<DayAttendance> {
  const d = toDay(day);
  // Those who work that day: a day off of a mission (its workDays) is left out.
  const rows = (await TeamAssignment.find({ $and: [scopeFor(pm), { cancelledAt: null, startsAt: { $lte: d }, endsAt: { $gte: d } }] }).limit(300).lean()).filter((r) => isWorkDay(r, day));
  const [members, { checks, absences }, reports, photos] = await Promise.all([
    toMembers(rows),
    recordsOf(rows.map((r) => r._id), { from: d, to: d }),
    reportsOfDay(rows.map((r) => r._id), day),
    photosOf(rows.map((r) => r._id), { from: d, to: d }),
  ]);
  const now = new Date();
  const counts = emptyCounts();
  const list: AttendanceRow[] = members.map((m) => {
    const c = checks.get(`${m.id}|${day}`);
    const a = absences.get(`${m.id}|${day}`);
    const { presence, lateMin } = presenceOf({ day, shift: m.shift!, checkedInAt: c?.at ?? null, now, reported: Boolean(a) });
    counts[presence] += 1;
    return { member: m, presence, lateMin, checkIn: checkInOf(c), absence: absenceOf(a), report: reports.get(m.id) ?? null, photos: photos.get(`${m.id}|${day}`) ?? [] };
  });
  list.sort((a, b) => PRESENCE_ORDER[a.presence] - PRESENCE_ORDER[b.presence] || a.member.promoter.name.localeCompare(b.member.promoter.name));
  return { day, counts, rows: list };
}

/**
 * A promoter of the caller's team: every assignment with the caller (latest first) and its attendance, their last
 * working days, their level and rating. 404 when they never were in the caller's team.
 */
export async function memberDetail(pm: Principal, promoterId: string): Promise<MemberDetail> {
  const rows = await TeamAssignment.find({ $and: [scopeFor(pm), { promoterId }] }).sort({ startsAt: -1 }).limit(100).lean();
  if (!rows.length) throw new HttpError(404, 'Not Found');
  const day = storeToday();
  const [members, profile, days] = await Promise.all([
    toMembers(rows),
    ProfessionalProfile.findOne({ userId: promoterId }, { careerLevel: 1, stats: 1 }).lean(),
    presenceDays(rows, dayString(rows.at(-1)!.startsAt), day),
  ]);
  if (!members.length) throw new HttpError(404, 'Not Found');
  // Today counts once it is decided or the PM has to act (not checked in yet); a shift not started yet is left out.
  const decided = days.filter((x) => x.presence !== 'upcoming' && x.presence !== 'due');
  const promoter = members[0].promoter;
  return {
    promoter: {
      ...promoter,
      phone: members.find((m) => m.promoter.phone)?.promoter.phone ?? null,
      careerLevel: profile?.careerLevel ?? null,
      ratingAvg: profile?.stats?.ratingCount ? (profile.stats.ratingAvg ?? null) : null,
    },
    attendance: countPresence(decided.map((x) => x.presence)),
    workedMin: decided.reduce((n, x) => n + x.paidMin, 0),
    assignments: members.map((m) => ({ ...m, attendance: countPresence(decided.filter((x) => String(x.row._id) === m.id).map((x) => x.presence)) })),
    recent: decided
      .sort((a, b) => b.day.localeCompare(a.day))
      .slice(0, RECENT_DAYS)
      .map((x) => ({ day: x.day, assignmentId: String(x.row._id), storeName: x.row.storeName ?? null, presence: x.presence, lateMin: x.lateMin, checkIn: x.checkIn, absence: x.absence })),
  };
}

/**
 * Attendance and coverage of the caller's team over a period (decided days only: past days, and today once checked
 * in or once the shift is over). Per promoter: present, late, reported, absent, rates and hours; per store: on how
 * many of its planned days someone came.
 */
export async function attendanceReport(pm: Principal, from: string, to: string): Promise<AttendanceReport> {
  const rows = await TeamAssignment.find({ $and: [scopeFor(pm), { cancelledAt: null, startsAt: { $lte: toDay(to) }, endsAt: { $gte: toDay(from) } }] }).limit(1000).lean();
  const days = (await presenceDays(rows, from, to)).filter((x) => x.presence !== 'upcoming' && x.presence !== 'due');
  const people = new Map((await User.find({ _id: { $in: rows.map((r) => r.promoterId) } }, { name: 1, isActive: 1 }).lean()).map((u) => [String(u._id), u]));

  const byPromoter = new Map<string, typeof days>();
  const byStore = new Map<string, typeof days>();
  for (const x of days) {
    const p = String(x.row.promoterId);
    byPromoter.set(p, [...(byPromoter.get(p) ?? []), x]);
    const s = x.row.storeName ?? '';
    byStore.set(s, [...(byStore.get(s) ?? []), x]);
  }
  const decided = days.filter((x) => x.presence !== 'missing');
  const series = new Map(daysWithin({ startsAt: from, endsAt: to }, from, to).map((d) => [d, { day: d, present: 0, late: 0, reported: 0, absent: 0 }]));
  for (const x of decided) {
    const s = series.get(x.day);
    if (s && (x.presence === 'present' || x.presence === 'late' || x.presence === 'reported' || x.presence === 'absent')) s[x.presence] += 1;
  }
  return {
    from,
    to,
    byDay: [...series.values()],
    totals: {
      ...countPresence(days.map((x) => x.presence)),
      planned: decided.length,
      workedMin: days.reduce((n, x) => n + x.paidMin, 0),
      offSite: days.filter((x) => x.checkIn?.onSite === false).length,
    },
    promoters: [...byPromoter]
      .flatMap(([id, list]) => {
        const u = people.get(id);
        if (!u) return [];
        const late = list.filter((x) => x.presence === 'late');
        return [{
          id,
          name: u.name,
          isActive: u.isActive,
          planned: list.filter((x) => x.presence !== 'missing').length,
          ...countPresence(list.map((x) => x.presence)),
          avgLateMin: late.length ? Math.round(late.reduce((n, x) => n + x.lateMin, 0) / late.length) : null,
          workedMin: list.reduce((n, x) => n + x.paidMin, 0),
          offSite: list.filter((x) => x.checkIn?.onSite === false).length,
          days: Object.fromEntries(list.map((x) => [x.day, x.presence])),
        }];
      })
      .sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101) || a.name.localeCompare(b.name)),
    stores: [...byStore]
      .map(([name, list]) => {
        const planned = new Set(list.filter((x) => x.presence !== 'missing').map((x) => x.day));
        const covered = new Set(list.filter((x) => x.presence === 'present' || x.presence === 'late').map((x) => x.day));
        const c = countPresence(list.map((x) => x.presence));
        return { name, days: planned.size, covered: covered.size, coverage: planned.size ? Math.round((covered.size / planned.size) * 100) : null, present: c.present, late: c.late, absent: c.absent + c.reported };
      })
      .sort((a, b) => (a.coverage ?? 101) - (b.coverage ?? 101) || a.name.localeCompare(b.name)),
  };
}

/** The PM dashboard: today's attendance and alerts, the team, gaps of the next 7 days, the last 30 days. */
export async function indicators(pm: Principal): Promise<Indicators> {
  const day = storeToday();
  const [attendance, team, last30, visits, absences] = await Promise.all([
    dayAttendance(pm, day),
    listMyTeam(pm),
    attendanceReport(pm, dayString(addDays(toDay(day), -(RATE_DAYS - 1))), day),
    StoreInspection.find({ $and: [scopeFor(pm), { day: { $gte: addDays(toDay(day), -RATE_DAYS) } }] }, { stands: 1 }).limit(500).lean(),
    // Absences reported for the coming days: the PM still has time to find cover.
    TeamAbsence.find({ $and: [scopeFor(pm), { day: { $gt: toDay(day), $lte: addDays(toDay(day), 7) } }] }).sort({ day: 1 }).limit(50).lean(),
  ]);
  const current = team.filter((m) => m.status === 'active' || m.status === 'planned');
  const soon = dayString(addDays(toDay(day), 7));
  const { totals } = last30;
  const byAssignment = new Map(team.map((m) => [m.id, m]));
  return {
    day,
    today: attendance.counts,
    alerts: attendance.rows.filter((r) => r.presence === 'missing' || r.presence === 'reported'),
    upcomingAbsences: absences.flatMap((a) => {
      const m = byAssignment.get(String(a.assignmentId));
      const d = dayString(a.day);
      // Only while the day is still theirs: once the PM replaced them, ended or cancelled the mission, it is settled.
      const theirs = m && (m.status === 'planned' || m.status === 'active') && d >= m.startsAt && d <= m.endsAt;
      return theirs ? [{ day: d, reason: a.reason, note: a.note ?? null, member: m }] : [];
    }),
    team: {
      people: new Set(current.map((m) => m.promoter.id)).size,
      onDuty: attendance.rows.length,
      startingSoon: current.filter((m) => m.status === 'planned' && m.startsAt <= soon).length,
      inactive: new Set(current.filter((m) => !m.promoter.isActive).map((m) => m.promoter.id)).size,
    },
    gaps: nextDays(day).flatMap((d) => {
      const stores = storesOnDay(team, d).stores.filter((s) => s.uncovered && !s.members.length).map((s) => s.name);
      return stores.length ? [{ day: d, stores }] : [];
    }),
    last30: { present: totals.present, late: totals.late, absent: totals.absent, reported: totals.reported, missing: totals.missing, rate: totals.rate, punctuality: totals.punctuality },
    workedMin30: totals.workedMin,
    trend: last30.byDay.slice(-14),
    visits: {
      count: visits.length,
      issues: visits.reduce((n, v) => n + v.stands.reduce((k, s) => k + Object.values(s.checks ?? {}).filter((x) => x === 'issue').length, 0), 0),
    },
  };
}

/** One CSV field: quoted when it holds the separator, a quote or a line break. */
const csv = (v: string | number | null | undefined) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** Words in the export, not codes (it is read by payroll or HR in a spreadsheet). */
const PRESENCE_WORDS: Record<Presence, string> = { present: 'On time', late: 'Late', missing: 'Not checked in', reported: 'Absence reported', absent: 'Absent', due: 'Not started', upcoming: 'Upcoming' };
const REASON_WORDS: Record<string, string> = { sick: 'Sick', transport: 'Transport', family: 'Family', other: 'Other' };
const hm = (min: number | null) => (min === null ? '' : `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`);

/**
 * The hours of the caller's team over a period, one line per promoter and working day, for payroll or HR: store,
 * stand, planned hours, arrival, departure, time worked (h:mm and decimal hours), attendance, minutes late, off site,
 * absence reported, then the hours that count (the PM's correction if any), its note and when the week was approved.
 * Semicolon-separated with a byte order mark, so a French Excel opens it as is.
 */
export async function attendanceCsv(pm: Principal, from: string, to: string) {
  const rows = await TeamAssignment.find({ $and: [scopeFor(pm), { cancelledAt: null, startsAt: { $lte: toDay(to) }, endsAt: { $gte: toDay(from) } }] }).limit(1000).lean();
  const [days, people, { fixes, approved }] = await Promise.all([
    presenceDays(rows, from, to),
    User.find({ _id: { $in: rows.map((r) => r.promoterId) } }, { name: 1 }).lean(),
    hoursRecords(rows, from, to),
  ]);
  const names = new Map(people.map((u) => [String(u._id), u.name]));
  const header = ['Date', 'Promoter', 'Store', 'Stand', 'Shift start', 'Shift end', 'Arrival', 'Departure', 'Worked (h:mm)', 'Worked (hours)', 'Attendance', 'Minutes late', 'Off site', 'Absence reported', 'Taken offline', 'Hours that count (h:mm)', 'Hours that count (hours)', 'Correction note', 'Week approved on'];
  const lines = days
    .filter((x) => x.presence !== 'upcoming')
    .sort((a, b) => a.day.localeCompare(b.day) || (names.get(String(a.row.promoterId)) ?? '').localeCompare(names.get(String(b.row.promoterId)) ?? ''))
    .map((x) => {
      const shift = shiftOf(x.row);
      const c = x.checkIn;
      const fix = fixes.get(`${x.row._id}|${x.day}`);
      const counted = fix ? fix.workedMin : (c?.workedMin ?? null);
      const approvedAt = approved.get(`${x.row.promoterId}|${weekStartOf(x.day)}`);
      return [
        x.day,
        names.get(String(x.row.promoterId)) ?? '',
        x.row.storeName ?? '',
        x.row.place ?? '',
        shift.from,
        shift.to,
        c ? storeTime(c.at) : '',
        c?.leftAt ? storeTime(c.leftAt) : '',
        hm(c?.workedMin ?? null),
        c?.workedMin != null ? (c.workedMin / 60).toFixed(2).replace('.', ',') : '',
        PRESENCE_WORDS[x.presence],
        x.presence === 'late' ? x.lateMin : '',
        c?.onSite === false ? `yes (${c.distanceM} m)` : '',
        x.absence ? (REASON_WORDS[x.absence.reason] ?? x.absence.reason) : '',
        c?.offline ? 'yes' : '',
        hm(counted),
        counted !== null ? (counted / 60).toFixed(2).replace('.', ',') : '',
        fix?.note ?? '',
        approvedAt ? dayString(approvedAt) : '',
      ].map(csv).join(';');
    });
  return `﻿${[header.join(';'), ...lines].join('\r\n')}\r\n`;
}

/** What the PM's phone keeps for offline use (src/lib/teams/offline-copy.ts): today's missions and the current team. */
export async function teamOfflineCopy(pm: Principal, name: string): Promise<TeamCopy> {
  const day = storeToday();
  const [att, team] = await Promise.all([dayAttendance(pm, day), listMyTeam(pm)]);
  return {
    at: new Date().toISOString(),
    name,
    day,
    today: att.rows.map((r) => ({
      name: r.member.promoter.name,
      phone: r.member.promoter.phone,
      store: r.member.storeName,
      place: r.member.place,
      shift: `${r.member.shift?.from ?? ''}-${r.member.shift?.to ?? ''}`,
      presence: r.presence,
      time: r.checkIn ? storeTime(r.checkIn.at) : null,
      lateMin: r.lateMin,
    })),
    team: team
      .filter((m) => m.status === 'active' || m.status === 'planned')
      .map((m) => ({ name: m.promoter.name, phone: m.promoter.phone, store: m.storeName, place: m.place, from: m.startsAt, to: m.endsAt, status: m.status })),
  };
}
