import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { Evaluation } from '@/models/Evaluation';
import { StoreInspection } from '@/models/StoreInspection';
import { TeamAbsence } from '@/models/TeamAbsence';
import { TeamAssignment } from '@/models/TeamAssignment';
import { TeamCheckIn } from '@/models/TeamCheckIn';
import { TeamDayReport } from '@/models/TeamDayReport';
import { TeamHoursFix } from '@/models/TeamHoursFix';
import { TeamPhoto } from '@/models/TeamPhoto';
import { User } from '@/models/User';
import { countPresence, daysWithin, goalPct, goalsOf, presenceOf, shiftOf, storeTime, storeToday, workedMin } from './attendance';
import { goalOfReport } from './day-reports';
import { dayString, statusOf } from './days';
import { paidMin } from './hours-rules';
import type { MissionSummary } from './schemas';
import { scopeFor } from './service';

const standKey = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

/**
 * The end-of-mission summary of one assignment of the caller's team (or how it stands so far): attendance and hours
 * (the PM's corrections count), what the promoter reported (sales, contacts, samples, against the daily goals), stand
 * photos, the store checks of that stand during the mission, and the evaluation. 404 for anyone else's.
 */
export async function missionSummary(pm: Principal, id: string): Promise<MissionSummary> {
  const row = await TeamAssignment.findOne({ $and: [scopeFor(pm), { _id: id }] }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  const today = storeToday();
  const startsAt = dayString(row.startsAt);
  const endsAt = dayString(row.endsAt);
  const last = endsAt < today ? endsAt : today;
  const q = { assignmentId: row._id };
  const [promoter, checks, absences, fixes, reports, photos, evaluation, inspections] = await Promise.all([
    User.findById(row.promoterId, { name: 1 }).lean(),
    TeamCheckIn.find(q).lean(),
    TeamAbsence.find(q, { day: 1 }).lean(),
    TeamHoursFix.find(q, { day: 1, workedMin: 1 }).lean(),
    TeamDayReport.find(q).lean(),
    TeamPhoto.find(q, { day: 1, createdAt: 1 }).sort({ createdAt: 1 }).limit(60).lean(),
    Evaluation.findOne({ assignmentId: row._id }, { rating: 1, attended: 1, comment: 1 }).lean(),
    row.storeName && row.location
      ? StoreInspection.find({ $and: [scopeFor(pm), { storeName: row.storeName, 'location.lat': row.location.lat, 'location.lng': row.location.lng, day: { $gte: row.startsAt, $lte: row.endsAt } }] }, { day: 1, stands: 1 }).lean()
      : Promise.resolve([]),
  ]);
  const by = <T extends { day: Date }>(list: T[]) => new Map(list.map((x) => [dayString(x.day), x]));
  const checkOf = by(checks), fixOf = by(fixes), reportOf = by(reports);
  const absent = new Set(absences.map((a) => dayString(a.day)));
  const photoCount = new Map<string, number>();
  for (const p of photos) photoCount.set(dayString(p.day), (photoCount.get(dayString(p.day)) ?? 0) + 1);

  const now = new Date();
  const shift = shiftOf(row);
  const goals = goalsOf(row);
  const days = row.cancelledAt || last < startsAt ? [] : daysWithin({ startsAt, endsAt, workDays: row.workDays }, startsAt, last).map((day) => {
    const c = checkOf.get(day);
    const r = reportOf.get(day);
    return {
      day,
      presence: presenceOf({ day, shift, checkedInAt: c?.at ?? null, now, reported: absent.has(day) }).presence,
      arrival: c ? storeTime(c.at) : null,
      departure: c?.leftAt ? storeTime(c.leftAt) : null,
      paidMin: paidMin(workedMin(c), fixOf.get(day)?.workedMin),
      report: r ? { sales: r.sales, contacts: r.contacts, samples: r.samples, stock: r.stock, goal: goalOfReport(r, row)?.sales ?? null } : null,
      photos: photoCount.get(day) ?? 0,
    };
  });
  const decided = days.filter((d) => d.presence !== 'due' && d.presence !== 'upcoming');
  // The goal of each report's day (the mission's goal for reports written before goals were kept on them), as in Field reports.
  const goalOf = (r: (typeof reports)[number]) => goalOfReport(r, row)?.sales ?? null;
  const withGoal = reports.filter((r) => goalOf(r));
  const stands = inspections.flatMap((v) => v.stands.filter((s) => standKey(s.place) === standKey(row.place) || s.promoterIds.some((p) => String(p) === String(row.promoterId))).map((s) => ({ day: dayString(v.day), s })));
  const sum = (k: 'sales' | 'contacts' | 'samples') => reports.reduce((n, r) => n + r[k], 0);
  const salesGoal = withGoal.reduce((n, r) => n + (goalOf(r) ?? 0), 0);

  return {
    id: String(row._id),
    status: statusOf(row),
    promoter: { id: String(row.promoterId), name: promoter?.name ?? '' },
    storeName: row.storeName ?? null,
    place: row.place ?? null,
    startsAt,
    endsAt,
    shift,
    goals,
    over: endsAt < today || Boolean(row.endedAt),
    attendance: countPresence(decided.map((d) => d.presence)),
    plannedDays: decided.length,
    workedMin: days.reduce((n, d) => n + d.paidMin, 0),
    totals: { reports: reports.length, sales: sum('sales'), contacts: sum('contacts'), samples: sum('samples'), stockAlerts: reports.filter((r) => r.stock !== 'ok').length },
    goalDays: { withGoal: withGoal.length, reached: withGoal.filter((r) => r.sales >= (goalOf(r) ?? Infinity)).length },
    salesVsGoal: goalPct(withGoal.reduce((n, r) => n + r.sales, 0), salesGoal),
    days,
    photos: photos.slice(-6).map((p) => ({ id: String(p._id), day: dayString(p.day) })),
    photoCount: photos.length,
    checks: {
      visits: stands.length,
      issues: stands.reduce((n, x) => n + Object.values(x.s.checks ?? {}).filter((v) => v === 'issue').length, 0),
      notes: stands.flatMap((x) => (x.s.note ? [{ day: x.day, note: x.s.note }] : [])),
    },
    evaluation: evaluation ? { rating: evaluation.rating, attended: evaluation.attended, comment: evaluation.comment ?? null } : null,
  };
}

