import { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { NotificationType } from '@/models/Notification';
import { TeamAbsence } from '@/models/TeamAbsence';
import { TeamAssignment, type TeamAssignmentDoc } from '@/models/TeamAssignment';
import { TeamCheckIn } from '@/models/TeamCheckIn';
import { TeamHoursFix } from '@/models/TeamHoursFix';
import { TeamTimesheet } from '@/models/TeamTimesheet';
import { User } from '@/models/User';
import { daysWithin, formatWorked, presenceOf, shiftOf, storeClock, storeTime, storeToday, workedMin } from './attendance';
import { addDays, dayString, toDay } from './days';
import { hoursDayState, paidMin, sheetState } from './hours-rules';
import { noticeId, sendNotice } from './notices';
import type { HoursDay, HoursFixBody, MyHours, WeekHours } from './schemas';
import { scopeFor } from './service';
import { weekStartOf } from './week';

/** How many weeks the promoter sees of their own hours. */
const MY_WEEKS = 6;

const key = (r: { assignmentId: Types.ObjectId; day: Date }) => `${r.assignmentId}|${dayString(r.day)}`;
const shortDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Every working day of these assignments in [from, to] with its check-in, absence and correction: one line of hours. */
async function hoursDays(rows: TeamAssignmentDoc[], from: string, to: string): Promise<(HoursDay & { promoterId: string })[]> {
  const ids = rows.map((r) => r._id);
  const q = { assignmentId: { $in: ids }, day: { $gte: toDay(from), $lte: toDay(to) } };
  const [checks, absences, fixes] = await Promise.all([TeamCheckIn.find(q).lean(), TeamAbsence.find(q, { assignmentId: 1, day: 1 }).lean(), TeamHoursFix.find(q).lean()]);
  const checkOf = new Map(checks.map((c) => [key(c), c]));
  const absent = new Set(absences.map(key));
  const fixOf = new Map(fixes.map((f) => [key(f), f]));
  const now = new Date();
  const { day: today, minutes } = storeClock(now);
  return rows.flatMap((r) => {
    if (r.cancelledAt) return [];
    const shift = shiftOf(r);
    return daysWithin({ startsAt: dayString(r.startsAt), endsAt: dayString(r.endsAt), workDays: r.workDays }, from, to).map((day) => {
      const k = `${r._id}|${day}`;
      const c = checkOf.get(k);
      const f = fixOf.get(k);
      const checkedMin = workedMin(c);
      return {
        promoterId: String(r.promoterId),
        day,
        assignmentId: String(r._id),
        storeName: r.storeName ?? null,
        place: r.place ?? null,
        shift,
        presence: presenceOf({ day, shift, checkedInAt: c?.at ?? null, now, reported: absent.has(k) }).presence,
        arrival: c ? storeTime(c.at) : null,
        departure: c?.leftAt ? storeTime(c.leftAt) : null,
        checkedMin,
        fix: f ? { workedMin: f.workedMin, note: f.note, at: f.updatedAt.toISOString() } : null,
        paidMin: paidMin(checkedMin, f?.workedMin),
        state: hoursDayState({ day, today, nowMin: minutes, shiftTo: shift.to, checkedIn: Boolean(c), checkedOut: Boolean(c?.leftAt), fixed: Boolean(f) }),
      };
    });
  });
}

const weekEnd = (start: string) => dayString(addDays(toDay(start), 6));
const sum = (days: { paidMin: number }[]) => days.reduce((n, d) => n + d.paidMin, 0);

/**
 * The caller's team hours for one week (Monday to Sunday), one block per promoter: each working day with arrival,
 * departure, the PM's correction and what counts, and whether the week is approved, still running, has a day to fix
 * (checked in, never checked out) or is ready to approve. Promoters with something to do first.
 */
export async function weekHours(pm: Principal, anyDay: string, promoterId?: string): Promise<WeekHours> {
  const start = weekStartOf(anyDay);
  const end = weekEnd(start);
  const rows = await TeamAssignment.find({
    $and: [scopeFor(pm), { cancelledAt: null, startsAt: { $lte: toDay(end) }, endsAt: { $gte: toDay(start) } }, ...(promoterId ? [{ promoterId: new Types.ObjectId(promoterId) }] : [])],
  }).limit(1000).lean();
  const [days, sheets, people] = await Promise.all([
    hoursDays(rows, start, end),
    TeamTimesheet.find({ $and: [scopeFor(pm), { week: toDay(start) }] }).lean(),
    User.find({ _id: { $in: rows.map((r) => r.promoterId) } }, { name: 1 }).lean(),
  ]);
  const names = new Map(people.map((u) => [String(u._id), u.name]));
  const sheetOf = new Map(sheets.map((s) => [String(s.promoterId), s]));
  const byPromoter = new Map<string, typeof days>();
  for (const d of days) byPromoter.set(d.promoterId, [...(byPromoter.get(d.promoterId) ?? []), d]);
  const ORDER = { 'to-fix': 0, ready: 1, open: 2, approved: 3 } as const;
  const promoters = [...byPromoter].map(([id, list]) => {
    const sheet = sheetOf.get(id);
    const own = list.sort((a, b) => a.day.localeCompare(b.day)).map(({ promoterId, ...d }) => (void promoterId, d));
    return {
      promoter: { id, name: names.get(id) ?? '' },
      days: own,
      totalMin: sheet ? sheet.totalMin : sum(own),
      state: sheetState(own.map((d) => d.state), Boolean(sheet)),
      toFix: own.filter((d) => d.state === 'no-departure').length,
      approval: sheet ? { id: String(sheet._id), approvedAt: sheet.approvedAt.toISOString(), totalMin: sheet.totalMin } : null,
    };
  });
  promoters.sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.promoter.name.localeCompare(b.promoter.name));
  return { start, end, totalMin: promoters.reduce((n, p) => n + p.totalMin, 0), promoters };
}

/** A day of one of the caller's assignments, or 404; never a later day, never in an approved week. */
async function fixableDay(pm: Principal, assignmentId: string, day: string) {
  const row = await TeamAssignment.findOne({ $and: [scopeFor(pm), { _id: assignmentId, cancelledAt: null }] }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  if (day < dayString(row.startsAt) || day > dayString(row.endsAt)) throw new HttpError(400, 'day: must be a day of the mission');
  if (day > storeToday()) throw new HttpError(400, 'day: must be today or earlier');
  if (await TeamTimesheet.exists({ projectManagerId: row.projectManagerId, promoterId: row.promoterId, week: toDay(weekStartOf(day)) })) {
    throw new HttpError(409, 'This week is approved: reopen it first', 'WEEK_APPROVED');
  }
  return row;
}

/**
 * The PM sets (or removes, with `workedMin: null`) the time a promoter worked on one day, with the reason. The
 * check-in is never changed. The promoter is told what was set and why.
 */
export async function setHoursFix(pm: Principal, b: HoursFixBody) {
  const row = await fixableDay(pm, b.assignmentId, b.day);
  const where = { assignmentId: row._id, day: toDay(b.day) };
  if (b.workedMin === null) {
    await TeamHoursFix.deleteOne(where);
    audit('team.hours_fix_removed', { actorId: pm.id, assignmentId: String(row._id), day: b.day });
    return { assignmentId: String(row._id), day: b.day, fix: null };
  }
  const fix = (await TeamHoursFix.findOneAndUpdate(
    where,
    { $set: { workedMin: b.workedMin, note: b.note! }, $setOnInsert: { projectManagerId: row.projectManagerId, promoterId: row.promoterId } },
    { upsert: true, returnDocument: 'after' },
  ).lean())!;
  audit('team.hours_fixed', { actorId: pm.id, assignmentId: String(row._id), day: b.day, workedMin: b.workedMin });
  await sendNotice(row.promoterId, noticeId('hours-fix', String(row._id), b.day, String(b.workedMin), b.note!), NotificationType.HOURS_UPDATE, {
    title: `Your hours on ${shortDay(b.day)} were set to ${formatWorked(b.workedMin)}`,
    message: `${[row.storeName, row.place].filter(Boolean).join(', ') || 'Your mission'}: your project manager's note: "${b.note}"`,
    link: '/app/missions#my-hours',
  }).catch(() => {});
  return { assignmentId: String(row._id), day: b.day, fix: { workedMin: fix.workedMin, note: fix.note, at: fix.updatedAt.toISOString() } };
}

/**
 * Approves one promoter's week for the caller's team: only once every day is over (409 `NOT_FINISHED`) and none is
 * left without a departure (409 `HOURS_TO_FIX`). The days and minutes are copied, the promoter is told the total.
 */
export async function approveWeek(pm: Principal, promoterId: string, week: string) {
  if (weekStartOf(week) !== week) throw new HttpError(400, 'week: must be a Monday');
  const { promoters } = await weekHours(pm, week, promoterId);
  const p = promoters[0];
  if (!p) throw new HttpError(404, 'Not Found');
  if (p.state === 'approved') throw new HttpError(409, 'Already approved', 'ALREADY_APPROVED');
  if (p.state === 'open') throw new HttpError(409, 'Some days of this week are not over yet', 'NOT_FINISHED');
  if (p.state === 'to-fix') throw new HttpError(409, `${p.toFix} day(s) without a departure: set the time first`, 'HOURS_TO_FIX');
  let sheet;
  try {
    sheet = await TeamTimesheet.create({
      projectManagerId: pm.id,
      promoterId,
      week: toDay(week),
      totalMin: p.totalMin,
      days: p.days.map((d) => ({ assignmentId: d.assignmentId, day: toDay(d.day), workedMin: d.paidMin, fixed: Boolean(d.fix) })),
      approvedAt: new Date(),
    });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw new HttpError(409, 'Already approved', 'ALREADY_APPROVED');
    throw e;
  }
  audit('team.hours_approved', { actorId: pm.id, promoterId, week, totalMin: p.totalMin });
  const pmName = (await User.findById(pm.id, { name: 1 }).lean())?.name ?? 'Your project manager';
  await sendNotice(promoterId, noticeId('hours-approved', String(sheet._id)), NotificationType.HOURS_UPDATE, {
    title: `Your hours were approved: ${formatWorked(p.totalMin)}`,
    message: `${pmName} approved your hours from ${shortDay(week)} to ${shortDay(weekEnd(week))}.`,
    link: '/app/missions#my-hours',
  }).catch(() => {});
  return { id: String(sheet._id), promoterId, week, approvedAt: sheet.approvedAt.toISOString(), totalMin: sheet.totalMin };
}

/** Reopens an approved week of the caller's team so its days can be corrected again (404 for anyone else's). */
export async function reopenWeek(pm: Principal, id: string) {
  const sheet = await TeamTimesheet.findOneAndDelete({ $and: [scopeFor(pm), { _id: id }] }).lean();
  if (!sheet) throw new HttpError(404, 'Not Found');
  audit('team.hours_reopened', { actorId: pm.id, promoterId: String(sheet.promoterId), week: dayString(sheet.week) });
  return { id, promoterId: String(sheet.promoterId), week: dayString(sheet.week), approvedAt: sheet.approvedAt.toISOString(), totalMin: sheet.totalMin };
}

/** The promoter's own hours of the last weeks (every project manager they worked for), latest first, and what was approved. */
export async function myHours(sp: Principal): Promise<MyHours> {
  const today = storeToday();
  const start = dayString(addDays(toDay(weekStartOf(today)), -7 * (MY_WEEKS - 1)));
  const [rows, sheets] = await Promise.all([
    TeamAssignment.find({ promoterId: sp.id, cancelledAt: null, startsAt: { $lte: toDay(today) }, endsAt: { $gte: toDay(start) } }).limit(300).lean(),
    TeamTimesheet.find({ promoterId: sp.id, week: { $gte: toDay(start) } }).lean(),
  ]);
  const days = (await hoursDays(rows, start, today)).filter((d) => d.presence !== 'upcoming');
  const weeks = new Map<string, typeof days>();
  for (const d of days) weeks.set(weekStartOf(d.day), [...(weeks.get(weekStartOf(d.day)) ?? []), d]);
  return [...weeks]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([week, list]) => {
      // A promoter may work for two managers in one week: the week is approved once both did, and the total adds up.
      const own = sheets.filter((s) => dayString(s.week) === week);
      const managers = new Set(rows.filter((r) => list.some((d) => d.assignmentId === String(r._id))).map((r) => String(r.projectManagerId)));
      const approved = own.length > 0 && [...managers].every((m) => own.some((s) => String(s.projectManagerId) === m));
      return {
        start: week,
        end: weekEnd(week),
        totalMin: sum(list),
        approval: approved ? { approvedAt: own.map((s) => s.approvedAt).sort((a, b) => b.getTime() - a.getTime())[0].toISOString(), totalMin: own.reduce((n, s) => n + s.totalMin, 0) } : null,
        days: list
          .sort((a, b) => a.day.localeCompare(b.day))
          .map((d) => ({ day: d.day, storeName: d.storeName, paidMin: d.paidMin, arrival: d.arrival, departure: d.departure, fixNote: d.fix?.note ?? null })),
      };
    });
}

/** Corrections and approvals of these assignments' days, for the hours export: by "assignmentId|day" and by "promoterId|week". */
export async function hoursRecords(rows: TeamAssignmentDoc[], from: string, to: string) {
  const [fixes, sheets] = await Promise.all([
    TeamHoursFix.find({ assignmentId: { $in: rows.map((r) => r._id) }, day: { $gte: toDay(from), $lte: toDay(to) } }).lean(),
    TeamTimesheet.find({ projectManagerId: { $in: [...new Set(rows.map((r) => String(r.projectManagerId)))] }, week: { $gte: toDay(weekStartOf(from)), $lte: toDay(to) } }).lean(),
  ]);
  return {
    fixes: new Map(fixes.map((f) => [key(f), f])),
    approved: new Map(sheets.map((s) => [`${s.promoterId}|${dayString(s.week)}`, s.approvedAt])),
  };
}
