import type { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { TeamAssignment } from '@/models/TeamAssignment';
import { TeamCheckIn } from '@/models/TeamCheckIn';
import { TeamDayReport, type TeamDayReportDoc } from '@/models/TeamDayReport';
import { User } from '@/models/User';
import { goalsOf, minutesOf, shiftOf, storeClock, storeToday } from './attendance';
import { addDays, dayString, toDay } from './days';
import { notifyStock } from './notices';
import { photosOf } from './photos';
import type { DayReportBody, MyDayReports, TeamDayReports } from './schemas';
import { scopeFor } from './service';

/** A report can be written or changed on the day and the 3 days after (a promoter may write it the next morning). */
const EDIT_DAYS = 3;
const HISTORY_DAYS = 30;

const shape = (r: TeamDayReportDoc) => ({ contacts: r.contacts, samples: r.samples, sales: r.sales, stock: r.stock, note: r.note ?? null, updatedAt: r.updatedAt.toISOString() });

const totalsOf = (rows: Pick<TeamDayReportDoc, 'contacts' | 'samples' | 'sales' | 'stock'>[]) => ({
  reports: rows.length,
  contacts: rows.reduce((n, r) => n + r.contacts, 0),
  samples: rows.reduce((n, r) => n + r.samples, 0),
  sales: rows.reduce((n, r) => n + r.sales, 0),
  stockAlerts: rows.filter((r) => r.stock !== 'ok').length,
});

/**
 * The promoter writes (or corrects) the report of a day they worked: their own assignment, a day they checked in,
 * today or the EDIT_DAYS before. A low or empty stock tells their project manager at once.
 */
export async function saveDayReport(sp: Principal, b: DayReportBody) {
  const row = await TeamAssignment.findOne({ _id: b.assignmentId, promoterId: sp.id, cancelledAt: null }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  const today = storeToday();
  if (b.day > today || b.day < dayString(addDays(toDay(today), -EDIT_DAYS))) throw new HttpError(400, `day: today or the ${EDIT_DAYS} days before`);
  const day = toDay(b.day);
  if (day < row.startsAt || day > row.endsAt) throw new HttpError(400, 'day: must be a day of the mission');
  if (!(await TeamCheckIn.exists({ assignmentId: row._id, day }))) throw new HttpError(409, 'Check in first: a report is for a day worked', 'NOT_CHECKED_IN');

  const { contacts, samples, sales, stock, note } = b;
  const saved = await TeamDayReport.findOneAndUpdate(
    { assignmentId: row._id, day },
    {
      // The day's goal as it stands when the report is written (corrected later the same day: the goal then).
      $set: { contacts, samples, sales, stock, ...(note && { note }), goals: goalsOf(row) },
      ...(!note && { $unset: { note: 1 } }),
      $setOnInsert: { projectManagerId: row.projectManagerId, promoterId: row.promoterId },
    },
    { upsert: true, returnDocument: 'after', runValidators: true },
  ).lean();
  audit('team.day_report_saved', { actorId: sp.id, assignmentId: String(row._id), day: b.day, stock });
  if (stock !== 'ok') await notifyStock(row, b.day, stock, note).catch(() => {});
  return { assignmentId: String(row._id), day: b.day, report: shape(saved!) };
}

/** The promoter's days worked over the last 30 days, each with its report (or none yet), latest first. */
export async function myDayReports(sp: Principal): Promise<MyDayReports> {
  const today = storeToday();
  const from = addDays(toDay(today), -(HISTORY_DAYS - 1));
  const checks = await TeamCheckIn.find({ promoterId: sp.id, day: { $gte: from, $lte: toDay(today) } }, { assignmentId: 1, day: 1, leftAt: 1 }).sort({ day: -1 }).limit(200).lean();
  const ids = checks.map((c) => c.assignmentId);
  const [rows, reports] = await Promise.all([
    TeamAssignment.find({ _id: { $in: ids }, promoterId: sp.id }, { storeName: 1, place: 1, goals: 1, shift: 1 }).lean(),
    TeamDayReport.find({ promoterId: sp.id, assignmentId: { $in: ids }, day: { $gte: from } }).lean(),
  ]);
  const byId = new Map(rows.map((r) => [String(r._id), r]));
  const byDay = new Map(reports.map((r) => [`${r.assignmentId}|${dayString(r.day)}`, r]));
  const oldest = dayString(addDays(toDay(today), -EDIT_DAYS));
  const { minutes } = storeClock(new Date());
  return {
    totals: totalsOf(reports),
    days: checks.flatMap((c) => {
      const r = byId.get(String(c.assignmentId));
      if (!r) return [];
      const d = dayString(c.day);
      const rep = byDay.get(`${c.assignmentId}|${d}`);
      // Today's report is asked for once the day is done: checked out, or the shift is over.
      if (!rep && d === today && !c.leftAt && minutes < minutesOf(shiftOf(r).to)) return [];
      return [{ day: d, assignmentId: String(c.assignmentId), storeName: r.storeName ?? null, place: r.place ?? null, editable: d >= oldest, goals: rep ? goalOfReport(rep, r) : goalsOf(r), report: rep ? shape(rep) : null }];
    }),
  };
}

/** The caller's team reports over a period: totals, sales per day, and each report with its promoter and store. */
export async function teamDayReports(pm: Principal, from: string, to: string): Promise<TeamDayReports> {
  const range = { day: { $gte: toDay(from), $lte: toDay(to) } };
  const [reports, worked] = await Promise.all([
    TeamDayReport.find({ $and: [scopeFor(pm), range] }).sort({ day: -1, updatedAt: -1 }).limit(1000).lean(),
    TeamCheckIn.countDocuments({ $and: [scopeFor(pm), range] }),
  ]);
  const [rows, people] = await Promise.all([
    TeamAssignment.find({ $and: [scopeFor(pm), { _id: { $in: reports.map((r) => r.assignmentId) } }] }, { storeName: 1, place: 1, goals: 1 }).lean(),
    User.find({ _id: { $in: reports.map((r) => r.promoterId) } }, { name: 1 }).lean(),
  ]);
  const byId = new Map(rows.map((r) => [String(r._id), r]));
  const names = new Map(people.map((u) => [String(u._id), u.name]));
  const photos = await photosOf(reports.map((r) => r.assignmentId), { from: toDay(from), to: toDay(to) });
  const days = new Map<string, { day: string; contacts: number; samples: number; sales: number }>();
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    const d = new Date(t).toISOString().slice(0, 10);
    days.set(d, { day: d, contacts: 0, samples: 0, sales: 0 });
  }
  for (const r of reports) {
    const d = days.get(dayString(r.day));
    if (!d) continue;
    d.contacts += r.contacts;
    d.samples += r.samples;
    d.sales += r.sales;
  }
  return {
    from,
    to,
    totals: totalsOf(reports),
    byDay: [...days.values()],
    reports: reports.map((r) => ({
      ...shape(r),
      day: dayString(r.day),
      assignmentId: String(r.assignmentId),
      storeName: byId.get(String(r.assignmentId))?.storeName ?? null,
      place: byId.get(String(r.assignmentId))?.place ?? null,
      promoter: { id: String(r.promoterId), name: names.get(String(r.promoterId)) ?? '' },
      goals: goalOfReport(r, byId.get(String(r.assignmentId))),
      photos: photos.get(`${r.assignmentId}|${dayString(r.day)}`) ?? [],
    })),
    // Days with a sales goal, and those where it was reached.
    goals: reports.reduce(
      (n, r) => {
        const g = goalOfReport(r, byId.get(String(r.assignmentId)))?.sales;
        return g ? { withGoal: n.withGoal + 1, reached: n.reached + (r.sales >= g ? 1 : 0) } : n;
      },
      { withGoal: 0, reached: 0 },
    ),
    missing: Math.max(0, worked - reports.length),
  };
}

/** The goal a report is judged on: the one kept with it, or (reports written before goals were kept) the mission's. */
export function goalOfReport(r: TeamDayReportDoc, row?: { goals?: { sales?: number | null; contacts?: number | null } | null }) {
  return r.goals !== undefined ? goalsOf(r) : row ? goalsOf(row) : null;
}

/** That day's reports of these assignments, for the PM's Today's missions. */
export async function reportsOfDay(ids: Types.ObjectId[], day: string) {
  const rows = await TeamDayReport.find({ assignmentId: { $in: ids }, day: toDay(day) }, { assignmentId: 1, contacts: 1, samples: 1, sales: 1, stock: 1 }).lean();
  return new Map(rows.map((r) => [String(r.assignmentId), { contacts: r.contacts, samples: r.samples, sales: r.sales, stock: r.stock }]));
}
