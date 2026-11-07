import { z } from 'zod';
import { ABSENCE_REASONS, isWorkDay, PRESENCES, WEEK_DAYS } from './attendance';
import { isRealDay } from './days';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'must be a 24-character hex id');

/** A calendar day, "YYYY-MM-DD". */
export const day = z.string().refine(isRealDay, 'must be a real day as YYYY-MM-DD');

/** A pin on the real map (WGS 84). */
export const location = z.strictObject({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

/** A building outline: a closed or open ring of [lng, lat] points (the first point may be repeated at the end). */
export const footprint = z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(3).max(200);

/** A time of day, store time, "09:30". */
export const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be a time as HH:MM');

/** Working hours each day of an assignment, store time (Tunisia). */
export const shift = z
  .strictObject({ from: time, to: time })
  .refine((s) => s.to > s.from, { path: ['to'], message: 'must be after from' })
  .describe('Working hours each day, store time; 09:00 to 17:00 when left out');

/** Daily goals of a mission: units sold and shoppers spoken to, each optional. */
export const goals = z
  .strictObject({ sales: z.number().int().min(0).max(10000).nullable().optional(), contacts: z.number().int().min(0).max(10000).nullable().optional() })
  .describe('Daily goals: units sold, shoppers spoken to');
const goalsShape = z.object({ sales: z.number().nullable(), contacts: z.number().nullable() });

/** Week days worked, as in a job offer ("monday"...), each once; the other days between the dates are days off. */
const workDays = z
  .array(z.enum(WEEK_DAYS))
  .min(1)
  .max(7)
  .refine((d) => new Set(d).size === d.length, 'each day once')
  .describe('Week days worked ("monday"...); every day when left out');

/** About 1 km: an outline belongs to the pinned store, not to a building across town. */
const NEAR = 0.01;

/** The PM never sends their own id: the team owner is always the caller. */
export const createAssignmentBody = z
  .strictObject({
    promoterId: objectId,
    startsAt: day,
    endsAt: day.describe('Last working day, inclusive'),
    storeName: z.string().trim().min(1).max(80).optional(),
    location: location.optional().describe('The stand on the Team map; needs storeName'),
    footprint: footprint.optional().describe("The store building's outline, drawn in 3D on the Team map; needs location"),
    place: z.string().trim().min(1).max(120).optional().describe('Where in the store, e.g. aisle 7'),
    shift: shift.optional(),
    goals: goals.optional(),
    workDays: workDays.optional(),
    offerId: objectId.optional().describe("One of the caller's open job offers for promoters: the mission takes its campaign, and its pay prices the hours"),
    campaignSpaceId: objectId.optional().describe("A stand booked for that offer's campaign (accepted): the mission's days must be within the booking; needs offerId"),
  })
  .refine((b) => b.endsAt >= b.startsAt, { path: ['endsAt'], message: 'must be on or after startsAt' })
  .refine((b) => !b.campaignSpaceId || b.offerId, { path: ['offerId'], message: 'is required with a campaignSpaceId' })
  .refine((b) => !b.workDays || (isWorkDay(b, b.startsAt) && isWorkDay(b, b.endsAt)), { path: ['workDays'], message: 'the first and last days must be work days' })
  .refine((b) => !b.location || b.storeName, { path: ['storeName'], message: 'is required with a location' })
  .refine((b) => !b.footprint || b.location, { path: ['location'], message: 'is required with a footprint' })
  .refine(
    (b) => !b.footprint || !b.location || b.footprint.every(([lng, lat]) => Math.abs(lng - b.location!.lng) < NEAR && Math.abs(lat - b.location!.lat) < NEAR),
    { path: ['footprint'], message: 'must be around the location' },
  );

/**
 * Changes an assignment of the caller's team: its days (the first day only before it starts) and its stand in the
 * same store. The promoter, store and owner never change here (replace the promoter instead).
 */
export const updateAssignmentBody = z
  .strictObject({
    startsAt: day.optional().describe('Only while the assignment has not started'),
    endsAt: day.optional().describe('Last working day, inclusive; today or later'),
    place: z.string().trim().min(1).max(120).nullable().optional().describe('The stand in the store (null: no place given)'),
    shift: shift.optional(),
    goals: goals.optional(),
    workDays: workDays.nullable().optional().describe('Week days worked; null: every day again'),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'nothing to change' })
  .refine((b) => !b.startsAt || !b.endsAt || b.endsAt >= b.startsAt, { path: ['endsAt'], message: 'must be on or after startsAt' });

/** A spot on the 3D store plan: x across the store as you walk in, y from the shop front to the back, 0 to 1. */
export const floorSpot = z.strictObject({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });

/** Places a stand on the store plan, or (null) goes back to placing it from its name. */
export const setSpotBody = z.strictObject({
  spot: floorSpot.nullable().describe('null: the plan places the stand from its name again'),
});

/** One item of a stand check: fine, a problem, or not checked. */
export const checkValue = z.enum(['ok', 'issue']).nullable();
/** What the PM checks at each stand: set up, products in stock, signage (POS material) in place, promoter there and in uniform. */
export const CHECK_ITEMS = ['stand', 'stock', 'signage', 'promoter'] as const;

/** A store visit: the checks of its stands, today. The PM and the promoters on each stand come from the server. */
export const saveInspectionBody = z.strictObject({
  storeName: z.string().trim().min(1).max(80),
  location,
  stands: z
    .array(
      z.strictObject({
        place: z.string().trim().min(1).max(120).nullable().describe('The stand as the assignments name it; null when no place is given'),
        checks: z.strictObject({ stand: checkValue, stock: checkValue, signage: checkValue, promoter: checkValue }),
        note: z.string().trim().max(280).optional(),
        promoters: z
          .array(z.strictObject({ id: objectId, value: checkValue }))
          .max(20)
          .optional()
          .describe('"There and in uniform" per promoter; only promoters working on that stand that day are kept, and checks.promoter becomes their summary'),
      }),
    )
    .min(1)
    .max(30),
});

/** Hands the rest of an assignment to another promoter, from `from` (today if left out) to its last day. */
export const replaceAssignmentBody = z.strictObject({
  promoterId: objectId,
  from: day.optional().describe('First day of the replacement; today if left out'),
});

/** Both or neither: with a period, promoters busy during it are left out. */
export const availablePromotersQuery = z
  .strictObject({ from: day.optional(), to: day.optional() })
  .refine((q) => !q.from === !q.to, { message: 'from and to go together' })
  .refine((q) => !q.from || !q.to || q.to >= q.from, { path: ['to'], message: 'must be on or after from' });

// Response shapes (documentation only). Keep in sync with toMember / toAvailable in service.ts.
export const assignmentStatus = z.enum(['planned', 'active', 'finished', 'ended', 'cancelled']);


export const presence = z.enum(PRESENCES);

export const teamMemberResponse = z.object({
  id: z.string().describe('Assignment id'),
  status: assignmentStatus,
  startsAt: z.string(),
  endsAt: z.string(),
  storeName: z.string().nullable(),
  location: z.object({ lat: z.number(), lng: z.number() }).nullable(),
  footprint: z.array(z.tuple([z.number(), z.number()])).nullable().describe('Building outline, [lng, lat] points'),
  place: z.string().nullable(),
  floorSpot: z.object({ x: z.number(), y: z.number() }).nullable().describe('Where the stand is on the 3D store plan, 0 to 1'),
  shift: z.object({ from: z.string(), to: z.string() }).optional().describe('Working hours each day, store time (always set in responses)'),
  absentDays: z.array(z.string()).optional().describe('Days the promoter reported they cannot come (always set in responses)'),
  goals: goalsShape.nullable().optional().describe('Daily goals set by the PM'),
  workDays: z.array(z.string()).optional().describe('Week days worked (only when not every day)'),
  today: z
    .object({ presence, time: z.string().nullable().describe('Check-in time, store time'), lateMin: z.number() })
    .optional()
    .describe("Today's check-in (Team map only)"),
  promoter: z.object({
    id: z.string(),
    name: z.string(),
    skills: z.array(z.string()),
    isActive: z.boolean().describe('false once HR deactivated the account'),
    phone: z.string().nullable().describe('Only while the assignment is planned or active'),
  }),
  evaluation: z.object({ rating: z.number(), attended: z.boolean() }).nullable().describe('Set once the PM evaluated this finished assignment'),
  campaign: z.object({ id: z.string(), name: z.string() }).optional().describe("The campaign of the job offer the mission comes from (only when there is one)"),
  bookedStand: z.boolean().optional().describe("true when the mission is on a stand booked for that campaign"),
});

export const replaceResponse = z.object({
  replaced: teamMemberResponse.describe('The original assignment, now ending the day before (or cancelled)'),
  replacement: teamMemberResponse.describe('The new assignment, same store and place, until the original last day'),
});

export const setSpotResponse = z.array(teamMemberResponse).describe('Every current assignment on that stand, now at the new spot');

export const inspectionResponse = z.object({
  id: z.string(),
  day: z.string(),
  visitedAt: z.string(),
  storeName: z.string(),
  location: z.object({ lat: z.number(), lng: z.number() }),
  stands: z.array(
    z.object({
      place: z.string().nullable(),
      checks: z.object({ stand: checkValue, stock: checkValue, signage: checkValue, promoter: checkValue }),
      note: z.string().nullable(),
      promoters: z.array(z.object({ id: z.string(), name: z.string(), check: checkValue.describe('"There and in uniform" for this person; null when not checked one by one') })),
    }),
  ),
  issues: z.number().describe('Checks marked "issue", all stands together (each promoter counted on their own)'),
});

export const availablePromoterResponse = z.object({ id: z.string(), name: z.string(), skills: z.array(z.string()) });

// Attendance (check-ins), week planner, member page, dashboard and reports.

/** A promoter checks in on today's day of one of their assignments. The position is optional (location refused). */
/** When it happened on the phone, sent later because there was no network (ISO time, the past 18 hours). */
const offlineAt = z.iso.datetime({ offset: true }).optional().describe('When it was taken on the phone, if sent later (no network)');

export const checkInBody = z.strictObject({
  assignmentId: objectId,
  at: offlineAt,
  position: z
    .strictObject({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100_000) })
    .optional()
    .describe('Where the phone is; only the distance to the stand is kept'),
});

/** The promoter leaves at the end of the day. */
export const checkOutBody = z.strictObject({ assignmentId: objectId, at: offlineAt });

/** The promoter cannot come on a day of their mission. */
export const absenceBody = z.strictObject({
  assignmentId: objectId,
  day: day.describe('Today or a later day of the mission'),
  reason: z.enum(ABSENCE_REASONS),
  note: z.string().trim().min(1).max(200).optional().describe('A word for the project manager'),
});

/** The promoter's end-of-day report: what happened on the stand that day. */
export const dayReportBody = z.strictObject({
  assignmentId: objectId,
  day: day.describe('A day they checked in, today or the 3 days before'),
  contacts: z.number().int().min(0).max(100_000).describe('Shoppers spoken to'),
  samples: z.number().int().min(0).max(100_000).describe('Samples or tastings given'),
  sales: z.number().int().min(0).max(100_000).describe('Units sold'),
  stock: z.enum(['ok', 'low', 'out']).describe('Stock left at the end of the day'),
  note: z.string().trim().min(1).max(500).optional(),
});

/** A brief to the whole team, the promoters of one store (as `name|lat|lng`, the Team map's key), or one promoter. */
export const briefBody = z
  .strictObject({
    target: z.enum(['team', 'store', 'promoter']),
    store: z.string().min(3).max(120).optional().describe('For a store brief: "name|lat|lng"'),
    promoterId: objectId.optional().describe('For a brief to one promoter'),
    text: z.string().trim().min(1).max(500),
  })
  .refine((b) => b.target !== 'store' || b.store, { path: ['store'], message: 'is required for a store brief' })
  .refine((b) => b.target !== 'promoter' || b.promoterId, { path: ['promoterId'], message: 'is required for a brief to one promoter' });

export const briefReplyBody = z.strictObject({ text: z.string().trim().min(1).max(300) });

export const dayQuery = z.strictObject({ day: day.optional().describe('Today (store time) if left out') });
export const weekQuery = z.strictObject({ start: day.optional().describe('Any day of the week; this week if left out') });

/** The project manager sets the time worked on one day (a forgotten check-out...), always with the reason; null removes it. */
export const hoursFixBody = z.strictObject({
  assignmentId: objectId,
  day,
  workedMin: z.number().int().min(0).max(24 * 60).nullable().describe('Minutes worked that day; null takes the check-in and check-out again'),
  note: z.string().trim().min(3).max(200).optional().describe('Why (required to set a time)'),
}).refine((b) => b.workedMin === null || b.note, { path: ['note'], message: 'is required to set a time' });

/** Approve one promoter's week (Monday). */
export const hoursApprovalBody = z.strictObject({ promoterId: objectId, week: day.describe('The Monday of the week') });

/** Days a promoter cannot work, said ahead of time. */
export const unavailabilityBody = z
  .strictObject({ startsAt: day, endsAt: day.describe('Last day, inclusive'), note: z.string().trim().min(1).max(120).optional().describe('For themselves; never shown to managers') })
  .refine((b) => b.endsAt >= b.startsAt, { path: ['endsAt'], message: 'must be on or after startsAt' });

/** A promoter asks a colleague of the same team to take one day of their mission. */
export const swapBody = z.strictObject({ assignmentId: objectId, day, toId: objectId.describe('The colleague'), note: z.string().trim().min(1).max(200).optional() });
export const swapColleaguesQuery = z.strictObject({ assignmentId: objectId, day });
export const swapAnswerBody = z.strictObject({ accept: z.boolean() });
export const swapDecisionBody = z.strictObject({ approve: z.boolean() });

/** A report period: at most 92 days. */
export const periodQuery = z
  .strictObject({ from: day.optional(), to: day.optional() })
  .refine((q) => !q.from === !q.to, { message: 'from and to go together' })
  .refine((q) => !q.from || !q.to || q.to >= q.from, { path: ['to'], message: 'must be on or after from' })
  .refine((q) => !q.from || !q.to || Date.parse(q.to) - Date.parse(q.from) <= 91 * 86_400_000, { path: ['to'], message: 'a period is 92 days at most' });

const absenceShape = z.object({ reason: z.enum(ABSENCE_REASONS), note: z.string().nullable(), at: z.string().describe('When it was reported') });
const checkInShape = z.object({
  at: z.string().describe('ISO time'),
  leftAt: z.string().nullable().describe('Check-out, ISO time'),
  workedMin: z.number().nullable().describe('Minutes between check-in and check-out'),
  offline: z.boolean().describe('Taken without a network and sent later'),
  onSite: z.boolean().nullable().describe('null: no position or no pin'),
  distanceM: z.number().nullable(),
});

export const checkInResponse = z.object({
  assignmentId: z.string(),
  day: z.string(),
  presence,
  lateMin: z.number(),
  checkIn: checkInShape,
});

export const checkOutResponse = z.object({ assignmentId: z.string(), day: z.string(), checkIn: checkInShape });
export const absenceResponse = z.object({ assignmentId: z.string(), day: z.string(), absence: absenceShape });

export const missionResponse = z.object({
  id: z.string().describe('Assignment id'),
  startsAt: z.string(),
  endsAt: z.string(),
  storeName: z.string().nullable(),
  place: z.string().nullable(),
  location: z.object({ lat: z.number(), lng: z.number() }).nullable(),
  shift: z.object({ from: z.string(), to: z.string() }),
  workDays: z.array(z.string()).nullable().describe('Week days worked; null: every day'),
  projectManager: z.object({ name: z.string(), phone: z.string().nullable() }),
  goals: goalsShape.nullable().describe('Daily goals set by the project manager'),
  photos: z.array(z.object({ id: z.string(), at: z.string() })).describe("Today's stand photos"),
  presence: presence.nullable().describe("Today's missions only"),
  lateMin: z.number(),
  window: z.enum(['open', 'early', 'closed']).nullable().describe("Whether a check-in is taken now (today's missions only)"),
  checkIn: checkInShape.nullable(),
  absence: absenceShape.nullable().describe("Today's reported absence"),
  reportedDays: z.array(z.string()).describe('Days of the next week already reported as absent'),
  plan: z
    .object({
      outline: z.array(z.object({ a: z.number(), b: z.number() })),
      extent: z.object({ minA: z.number(), maxA: z.number(), minB: z.number(), maxB: z.number() }),
      shelves: z.array(z.object({ a: z.number(), b: z.number(), w: z.number(), d: z.number() })),
      size: z.number(),
      stands: z.array(z.object({ key: z.string(), place: z.string().nullable(), mine: z.boolean(), people: z.number(), a: z.number(), b: z.number() })),
    })
    .nullable()
    .describe("Today's missions: the store plan seen from the entrance (metres across and into the store), the promoter's stand marked; the same plan as the project manager's"),
});
export const myMissionsResponse = z.object({ day: z.string(), today: z.array(missionResponse), upcoming: z.array(missionResponse).describe('Missions with days after today (an ongoing one too)') });

const presenceCounts = z.object({ present: z.number(), late: z.number(), absent: z.number(), reported: z.number(), missing: z.number(), rate: z.number().nullable(), punctuality: z.number().nullable() });

export const attendanceRowResponse = z.object({
  member: teamMemberResponse,
  presence,
  lateMin: z.number(),
  checkIn: checkInShape.nullable(),
  absence: absenceShape.nullable(),
  report: z.object({ contacts: z.number(), samples: z.number(), sales: z.number(), stock: z.enum(['ok', 'low', 'out']) }).nullable().optional().describe("That day's end-of-day report"),
  photos: z.array(z.object({ id: z.string(), at: z.string() })).optional().describe("That day's stand photos"),
});
export const dayAttendanceResponse = z.object({
  day: z.string(),
  counts: z.record(presence, z.number()),
  rows: z.array(attendanceRowResponse).describe('Who needs attention first: not checked in, late, absent, not started, present'),
});

export const weekResponse = z.object({
  start: z.string(),
  days: z.array(z.object({ day: z.string(), members: z.array(teamMemberResponse), needsCover: z.array(z.string()) })),
});

export const memberDetailResponse = z.object({
  promoter: z.object({
    id: z.string(),
    name: z.string(),
    skills: z.array(z.string()),
    isActive: z.boolean(),
    phone: z.string().nullable().describe('Only while one of their assignments with the caller is planned or active'),
    careerLevel: z.string().nullable(),
    ratingAvg: z.number().nullable(),
  }),
  attendance: presenceCounts,
  workedMin: z.number().describe('Minutes worked (checked in and out) with the caller'),
  assignments: z.array(teamMemberResponse.extend({ attendance: presenceCounts })).describe('Every assignment with the caller, latest first'),
  recent: z.array(z.object({ day: z.string(), assignmentId: z.string(), storeName: z.string().nullable(), presence, lateMin: z.number(), checkIn: checkInShape.nullable(), absence: absenceShape.nullable() })).describe('The last 14 working days'),
});

export const indicatorsResponse = z.object({
  day: z.string(),
  today: z.record(presence, z.number()),
  alerts: z.array(attendanceRowResponse).describe('Today: promoters whose shift started without a check-in, and absences reported'),
  upcomingAbsences: z.array(z.object({ day: z.string(), reason: z.enum(ABSENCE_REASONS), note: z.string().nullable(), member: teamMemberResponse })).describe('Absences reported for the next 7 days'),
  team: z.object({ people: z.number(), onDuty: z.number(), startingSoon: z.number(), inactive: z.number() }),
  gaps: z.array(z.object({ day: z.string(), stores: z.array(z.string()) })).describe('Stores needing cover in the next 7 days'),
  last30: presenceCounts,
  workedMin30: z.number(),
  trend: z.array(z.object({ day: z.string(), present: z.number(), late: z.number(), reported: z.number(), absent: z.number() })).describe('The last 14 days'),
  visits: z.object({ count: z.number(), issues: z.number() }).describe('Store inspections of the last 30 days'),
});

export const attendanceReportResponse = z.object({
  from: z.string(),
  to: z.string(),
  totals: presenceCounts.extend({ planned: z.number(), workedMin: z.number(), offSite: z.number().describe('Check-ins far from the stand') }),
  byDay: z.array(z.object({ day: z.string(), present: z.number(), late: z.number(), reported: z.number(), absent: z.number() })).describe('Each day of the period'),
  promoters: z.array(
    presenceCounts.extend({
      id: z.string(),
      name: z.string(),
      isActive: z.boolean(),
      planned: z.number(),
      avgLateMin: z.number().nullable(),
      workedMin: z.number(),
      offSite: z.number().describe('Check-ins far from the stand'),
      days: z.record(z.string(), presence).describe('Presence per working day'),
    }),
  ),
  stores: z.array(z.object({ name: z.string(), days: z.number().describe('Days someone was planned (decided days only)'), covered: z.number().describe('Of those, days someone checked in'), coverage: z.number().nullable(), present: z.number(), late: z.number(), absent: z.number() })),
});

export const myHistoryResponse = z.object({
  from: z.string(),
  to: z.string(),
  counts: presenceCounts,
  workedMin: z.number(),
  careerLevel: z.string().nullable(),
  ratingAvg: z.number().nullable(),
  days: z.array(z.object({ day: z.string(), storeName: z.string().nullable(), presence, lateMin: z.number(), checkIn: checkInShape.nullable() })),
  evaluations: z.array(z.object({ rating: z.number(), attended: z.boolean(), comment: z.string().nullable(), storeName: z.string().nullable(), startsAt: z.string().nullable(), endsAt: z.string().nullable() })),
});

const dayReportShape = z.object({ contacts: z.number(), samples: z.number(), sales: z.number(), stock: z.enum(['ok', 'low', 'out']), note: z.string().nullable(), updatedAt: z.string() });
const reportTotals = z.object({ reports: z.number(), contacts: z.number(), samples: z.number(), sales: z.number(), stockAlerts: z.number() });

export const dayReportResponse = z.object({ assignmentId: z.string(), day: z.string(), report: dayReportShape });

export const myDayReportsResponse = z.object({
  totals: reportTotals.describe('The last 30 days'),
  days: z.array(
    z.object({
      day: z.string(),
      assignmentId: z.string(),
      storeName: z.string().nullable(),
      place: z.string().nullable(),
      editable: z.boolean().describe('Today or the 3 days before'),
      goals: goalsShape.nullable(),
      report: dayReportShape.nullable(),
    }),
  ).describe('Days they checked in during the last 30 days, latest first'),
});

export const teamDayReportsResponse = z.object({
  from: z.string(),
  to: z.string(),
  totals: reportTotals,
  byDay: z.array(z.object({ day: z.string(), contacts: z.number(), samples: z.number(), sales: z.number() })),
  reports: z.array(dayReportShape.extend({ day: z.string(), assignmentId: z.string(), storeName: z.string().nullable(), place: z.string().nullable(), promoter: z.object({ id: z.string(), name: z.string() }), goals: goalsShape.nullable(), photos: z.array(z.object({ id: z.string(), at: z.string() })) })),
  goals: z.object({ withGoal: z.number(), reached: z.number() }).describe('Reports whose day had a sales goal, and how many reached it'),
  missing: z.number().describe('Days someone checked in and wrote no report'),
});

export const briefResponse = z.object({
  id: z.string(),
  target: z.enum(['team', 'store', 'promoter']),
  storeName: z.string().nullable(),
  text: z.string(),
  sentAt: z.string(),
  recipients: z.array(z.object({ id: z.string(), name: z.string(), readAt: z.string().nullable(), reply: z.string().nullable(), repliedAt: z.string().nullable() })),
});

export const myBriefResponse = z.object({
  id: z.string(),
  from: z.string().describe("The project manager's name"),
  text: z.string(),
  sentAt: z.string(),
  readAt: z.string().nullable(),
  reply: z.string().nullable(),
});

export const busyPromoterResponse = z.object({
  id: z.string(),
  name: z.string(),
  skills: z.array(z.string()),
  busy: z.array(z.object({ startsAt: z.string(), endsAt: z.string() })).describe('Their assignments overlapping the period (any team; no store or manager given)'),
  unavailable: z.array(z.object({ startsAt: z.string(), endsAt: z.string() })).optional().describe('Days they said they cannot work (dates only); left out when none'),
});

export const swapResponse = z.object({
  id: z.string(),
  day: z.string(),
  status: z.enum(['asked', 'accepted', 'declined', 'refused', 'cancelled', 'approved', 'expired']),
  note: z.string().nullable(),
  from: z.object({ id: z.string(), name: z.string() }),
  to: z.object({ id: z.string(), name: z.string() }),
  storeName: z.string().nullable(),
  place: z.string().nullable(),
  shift: z.object({ from: z.string(), to: z.string() }),
  askedAt: z.string(),
});
export const mySwapsResponse = z.object({ sent: z.array(swapResponse), received: z.array(swapResponse) });
export const teamSwapsResponse = z.object({ waiting: z.array(swapResponse).describe('Accepted by the colleague, waiting for the caller'), decided: z.array(swapResponse) });
export const colleagueResponse = z.object({ id: z.string(), name: z.string() });

const countsShape = z.object({ present: z.number(), late: z.number(), absent: z.number(), reported: z.number(), missing: z.number(), rate: z.number().nullable(), punctuality: z.number().nullable() });
export const missionSummaryResponse = z.object({
  id: z.string(),
  status: z.enum(['planned', 'active', 'finished', 'ended', 'cancelled']),
  promoter: z.object({ id: z.string(), name: z.string() }),
  storeName: z.string().nullable(),
  place: z.string().nullable(),
  startsAt: z.string(),
  endsAt: z.string(),
  shift: z.object({ from: z.string(), to: z.string() }),
  goals: goalsShape.nullable(),
  over: z.boolean().describe('The mission is over (its last day passed or it was ended)'),
  attendance: countsShape,
  plannedDays: z.number().describe('Days so far whose attendance is decided'),
  workedMin: z.number().describe('Hours that count, corrections included'),
  totals: z.object({ reports: z.number(), sales: z.number(), contacts: z.number(), samples: z.number(), stockAlerts: z.number() }),
  goalDays: z.object({ withGoal: z.number(), reached: z.number() }),
  salesVsGoal: z.number().nullable().describe('Sales on days with a goal, as a % of those goals'),
  days: z.array(z.object({
    day: z.string(),
    presence: z.enum(PRESENCES),
    arrival: z.string().nullable(),
    departure: z.string().nullable(),
    paidMin: z.number(),
    report: z.object({ sales: z.number(), contacts: z.number(), samples: z.number(), stock: z.string(), goal: z.number().nullable() }).nullable(),
    photos: z.number(),
  })),
  photos: z.array(z.object({ id: z.string(), day: z.string() })).describe('The last 6 stand photos'),
  photoCount: z.number(),
  checks: z.object({ visits: z.number(), issues: z.number(), notes: z.array(z.object({ day: z.string(), note: z.string() })) }),
  evaluation: z.object({ rating: z.number(), attended: z.boolean(), comment: z.string().nullable() }).nullable(),
});

export const myUnavailabilityResponse = z.object({ id: z.string(), startsAt: z.string(), endsAt: z.string(), note: z.string().nullable() });

export const planningResponse = z.object({
  id: z.string().describe('Job offer id'),
  title: z.string(),
  campaign: z.string().nullable(),
  campaignId: z.string().nullable(),
  workDays: z.array(z.string()).nullable().describe("The offer's week days worked; null: every day"),
  stands: z
    .array(z.object({ id: z.string().describe('CampaignSpace id'), name: z.string(), storeName: z.string(), city: z.string(), from: z.string(), to: z.string() }))
    .describe("The campaign's stands booked and accepted by the hypermarket, still running"),
  startsAt: z.string(),
  endsAt: z.string(),
  shift: z.object({ from: z.string(), to: z.string() }),
});

const hoursDayShape = z.object({
  day: z.string(),
  assignmentId: z.string(),
  storeName: z.string().nullable(),
  place: z.string().nullable(),
  shift: z.object({ from: z.string(), to: z.string() }),
  presence: z.enum(PRESENCES),
  arrival: z.string().nullable().describe('Store time, HH:MM'),
  departure: z.string().nullable(),
  checkedMin: z.number().nullable().describe('From the check-in and check-out'),
  fix: z.object({ workedMin: z.number(), note: z.string(), at: z.string() }).nullable(),
  paidMin: z.number().describe('What counts: the correction, else the checked time'),
  state: z.enum(['done', 'pending', 'no-departure']),
});
const approvalShape = z.object({ id: z.string(), approvedAt: z.string(), totalMin: z.number() });

export const weekHoursResponse = z.object({
  start: z.string(),
  end: z.string(),
  totalMin: z.number(),
  promoters: z.array(z.object({
    promoter: z.object({ id: z.string(), name: z.string() }),
    days: z.array(hoursDayShape),
    totalMin: z.number(),
    state: z.enum(['approved', 'open', 'to-fix', 'ready']),
    toFix: z.number(),
    approval: approvalShape.nullable(),
  })),
});

export const hoursFixResponse = z.object({ assignmentId: z.string(), day: z.string(), fix: z.object({ workedMin: z.number(), note: z.string(), at: z.string() }).nullable() });
export const hoursApprovalResponse = approvalShape.extend({ promoterId: z.string(), week: z.string() });

export const myHoursResponse = z.array(z.object({
  start: z.string(),
  end: z.string(),
  totalMin: z.number(),
  approval: z.object({ approvedAt: z.string(), totalMin: z.number() }).nullable(),
  days: z.array(z.object({ day: z.string(), storeName: z.string().nullable(), paidMin: z.number(), arrival: z.string().nullable(), departure: z.string().nullable(), fixNote: z.string().nullable() })),
})).describe('The last weeks, latest first');

// Shared with client components (this file has no server-only imports).
export type TeamMember = z.infer<typeof teamMemberResponse>;
export type FloorSpot = z.infer<typeof floorSpot>;
export type Inspection = z.infer<typeof inspectionResponse>;
export type StandChecks = Inspection['stands'][number]['checks'];
export type AvailablePromoter = z.infer<typeof availablePromoterResponse>;
export type CheckInBody = z.infer<typeof checkInBody>;
export type AbsenceBody = z.infer<typeof absenceBody>;
export type MyHistory = z.infer<typeof myHistoryResponse>;
export type DayReportBody = z.infer<typeof dayReportBody>;
export type BriefBody = z.infer<typeof briefBody>;
export type Brief = z.infer<typeof briefResponse>;
export type MyBrief = z.infer<typeof myBriefResponse>;
export type MyDayReports = z.infer<typeof myDayReportsResponse>;
export type TeamDayReports = z.infer<typeof teamDayReportsResponse>;
export type Mission = z.infer<typeof missionResponse>;
export type AttendanceRow = z.infer<typeof attendanceRowResponse>;
export type DayAttendance = z.infer<typeof dayAttendanceResponse>;
export type MemberDetail = z.infer<typeof memberDetailResponse>;
export type Indicators = z.infer<typeof indicatorsResponse>;
export type AttendanceReport = z.infer<typeof attendanceReportResponse>;
export type BusyPromoter = z.infer<typeof busyPromoterResponse>;
export type Planning = z.infer<typeof planningResponse>;
export type MissionSummary = z.infer<typeof missionSummaryResponse>;
export type SwapBody = z.infer<typeof swapBody>;
export type Swap = z.infer<typeof swapResponse>;
export type UnavailabilityBody = z.infer<typeof unavailabilityBody>;
export type MyUnavailability = z.infer<typeof myUnavailabilityResponse>;
export type HoursFixBody = z.infer<typeof hoursFixBody>;
export type WeekHours = z.infer<typeof weekHoursResponse>;
export type HoursDay = WeekHours['promoters'][number]['days'][number];
export type MyHours = z.infer<typeof myHoursResponse>;
