import { randomBytes } from 'node:crypto';
import { Types } from 'mongoose';
import { audit } from '@/lib/auth/audit';
import type { Principal } from '@/lib/auth/principal';
import { Role } from '@/lib/auth/roles';
import { HttpError } from '@/lib/http/errors';
import { Interview, InterviewStatus, MeetProvider, type InterviewDoc } from '@/models/Interview';
import { Notification, NotificationType } from '@/models/Notification';
import { User } from '@/models/User';
import { cancelMeetEvent, createMeetEvent, isGoogleMeetEnabled, moveMeetEvent } from './google-meet';
import type { CreateInterviewBody, PublicInterview, UpdateInterviewBody } from './schemas';

/** An interview is planned at most a year ahead, and not in the past (a minute of slack for the clock). */
const MAX_AHEAD_MS = 365 * 86_400_000;

/** A Jitsi Meet room nobody can guess: free, no account, opens in the browser on a phone or a computer. */
export const jitsiRoom = () => `https://meet.jit.si/ThirdEye-Entretien-${randomBytes(12).toString('hex')}`;

function checkDate(when: Date) {
  const now = Date.now();
  if (when.getTime() < now - 60_000) throw new HttpError(400, 'The interview must be in the future', 'INTERVIEW_IN_PAST');
  if (when.getTime() > now + MAX_AHEAD_MS) throw new HttpError(400, 'The interview must be within a year', 'INTERVIEW_TOO_FAR');
}

/** The interviewee: an active project manager HR has not hired yet (sales promoters get in without an interview). */
async function findCandidate(id: string) {
  const candidate = await User.findOne({ _id: id, role: Role.PROJECT_MANAGER }, { name: 1, email: 1, isActive: 1, hiredAt: 1 }).lean();
  if (!candidate) throw new HttpError(404, 'Not Found');
  if (!candidate.isActive) throw new HttpError(400, 'User is deactivated');
  if (candidate.hiredAt) throw new HttpError(409, 'Already hired', 'ALREADY_HIRED');
  return candidate;
}

async function toPublic(rows: InterviewDoc[]): Promise<PublicInterview[]> {
  const ids = [...new Set(rows.flatMap((r) => [String(r.candidateId), String(r.hrId)]))];
  const users = await User.find({ _id: { $in: ids } }, { name: 1 }).lean();
  const names = new Map(users.map((u) => [String(u._id), u.name]));
  return rows.map((r) => ({
    id: String(r._id),
    candidateId: String(r.candidateId),
    candidateName: names.get(String(r.candidateId)) ?? null,
    hrName: names.get(String(r.hrId)) ?? null,
    scheduledAt: r.scheduledAt.toISOString(),
    durationMinutes: r.durationMinutes,
    meetUrl: r.meetUrl,
    provider: r.provider,
    note: r.note ?? null,
    status: r.status,
  }));
}

/** "Tuesday 4 November at 10:30", in Tunisia's time zone (the app's users; the project manager's area is in English). */
const when = (d: Date) =>
  d.toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Tunis' });

/**
 * Tells the candidate. One notification per interview and type (unique index): moving the interview rewrites it and
 * marks it unread again instead of piling up notifications. The candidate reads it on /profil, their page until hired.
 */
async function notify(row: InterviewDoc, type: NotificationType) {
  const scheduled = type === NotificationType.INTERVIEW_SCHEDULED;
  await Notification.updateOne(
    { userId: row.candidateId, applicationId: row._id, type },
    {
      $set: {
        title: scheduled ? 'Online interview scheduled' : 'Online interview cancelled',
        message: scheduled
          ? `Your interview with the HR team is on ${when(row.scheduledAt)} (${row.durationMinutes} min). The video call link is on your page.`
          : `Your interview on ${when(row.scheduledAt)} is cancelled. The HR team will suggest another date.`,
        link: '/profil',
        read: false,
      },
    },
    { upsert: true },
  );
}

/**
 * The meeting link: the one HR pasted, else a Google Meet link (Google Calendar event, the candidate gets Google's
 * invitation by e-mail), else a Jitsi room when Google is not set up or does not answer (the interview still happens).
 */
async function meetingFor(body: CreateInterviewBody, candidate: { name: string; email: string }, scheduledAt: Date) {
  if (body.meetUrl) return { meetUrl: body.meetUrl, provider: MeetProvider.CUSTOM };
  if (isGoogleMeetEnabled()) {
    try {
      const { meetUrl, eventId } = await createMeetEvent({ start: scheduledAt, durationMinutes: body.durationMinutes, candidate, note: body.note });
      return { meetUrl, provider: MeetProvider.GOOGLE_MEET, googleEventId: eventId };
    } catch (err) {
      console.warn('Google Meet unavailable, falling back to Jitsi Meet:', err);
    }
  }
  return { meetUrl: jitsiRoom(), provider: MeetProvider.JITSI };
}

export async function scheduleInterview(actor: Principal, body: CreateInterviewBody) {
  const candidate = await findCandidate(body.candidateId);
  const scheduledAt = new Date(body.scheduledAt);
  checkDate(scheduledAt);
  const meeting = await meetingFor(body, candidate, scheduledAt);
  const row = await Interview.create({
    candidateId: body.candidateId,
    hrId: actor.id,
    scheduledAt,
    durationMinutes: body.durationMinutes,
    ...meeting,
    note: body.note || undefined,
  }).catch(async (err) => {
    // Not saved: don't leave an invitation for an interview the app does not know about.
    if (meeting.googleEventId) await cancelMeetEvent(meeting.googleEventId).catch(() => {});
    throw err;
  });
  await notify(row.toObject(), NotificationType.INTERVIEW_SCHEDULED);
  audit('interview.scheduled', { actorId: actor.id, candidateId: body.candidateId, interviewId: String(row._id) });
  return (await toPublic([row.toObject()]))[0];
}

/** HR sees every interview (one HR team), newest first; a candidate id narrows it to that person. */
export async function listInterviews(query: { candidateId?: string }) {
  const rows = await Interview.find(query.candidateId ? { candidateId: query.candidateId } : {}).sort({ scheduledAt: -1 }).limit(200).lean();
  return { items: await toPublic(rows) };
}

/** The candidate's own interviews still to come or just started (not cancelled), soonest first. */
export async function listMyInterviews(actor: Principal) {
  const rows = await Interview.find({
    candidateId: actor.id,
    status: InterviewStatus.SCHEDULED,
    // Kept on screen until the end of the slot plus an hour, so a late candidate still finds the link.
    scheduledAt: { $gte: new Date(Date.now() - 4 * 3_600_000) },
  })
    .sort({ scheduledAt: 1 })
    .limit(5)
    .lean();
  return { items: await toPublic(rows) };
}

export async function updateInterview(actor: Principal, id: string, body: UpdateInterviewBody) {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Not Found');
  const row = await Interview.findById(id).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  if (row.status !== InterviewStatus.SCHEDULED) throw new HttpError(409, 'Interview already closed', 'INTERVIEW_CLOSED');

  const set: Partial<InterviewDoc> = {};
  if (body.scheduledAt) {
    set.scheduledAt = new Date(body.scheduledAt);
    checkDate(set.scheduledAt);
  }
  if (body.durationMinutes) set.durationMinutes = body.durationMinutes;
  if (body.meetUrl) Object.assign(set, { meetUrl: body.meetUrl, provider: MeetProvider.CUSTOM });
  if (body.note !== undefined) set.note = body.note;
  if (body.status) set.status = body.status;

  // A pasted link replaces the Google event (deleted by syncGoogle below): forget its id.
  const unset = body.meetUrl && row.googleEventId ? { $unset: { googleEventId: 1 } } : {};
  // Guarded by the status, so two HR managers closing it at once can't both succeed.
  const updated = await Interview.findOneAndUpdate({ _id: id, status: InterviewStatus.SCHEDULED }, { $set: set, ...unset }, { returnDocument: 'after' }).lean();
  if (!updated) throw new HttpError(409, 'Interview already closed', 'INTERVIEW_CLOSED');

  await syncGoogle(row, updated, body);
  if (body.status === InterviewStatus.CANCELLED) await notify(updated, NotificationType.INTERVIEW_CANCELLED);
  else if (!body.status && (body.scheduledAt || body.durationMinutes || body.meetUrl)) await notify(updated, NotificationType.INTERVIEW_SCHEDULED);
  audit('interview.updated', { actorId: actor.id, interviewId: id, status: updated.status });
  return (await toPublic([updated]))[0];
}

/**
 * Keeps the Google Calendar event in step: moved with the interview, deleted when it is cancelled or replaced by a
 * pasted link (Google e-mails the candidate each time). A Google error does not undo the change made here.
 */
async function syncGoogle(before: InterviewDoc, after: InterviewDoc, body: UpdateInterviewBody) {
  if (!before.googleEventId || !isGoogleMeetEnabled()) return;
  try {
    if (body.status === InterviewStatus.CANCELLED || after.provider !== MeetProvider.GOOGLE_MEET) await cancelMeetEvent(before.googleEventId);
    else if (body.scheduledAt || body.durationMinutes || body.note !== undefined) await moveMeetEvent(before.googleEventId, after.scheduledAt, after.durationMinutes, after.note);
  } catch (err) {
    console.warn('Google Calendar event not updated:', err);
  }
}
