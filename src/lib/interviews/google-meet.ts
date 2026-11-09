import { randomUUID } from 'node:crypto';
import { env } from '@/lib/env';

/**
 * Google Calendar events with a Google Meet link, for HR interviews. A Meet link can't be made up: Google creates it
 * with the event (conferenceData). Plain fetch on the REST API, no SDK. The account that hosts the interviews granted
 * access once (scripts/google-auth.mjs), the refresh token it gave is in GOOGLE_REFRESH_TOKEN.
 */

const CALENDAR = 'https://www.googleapis.com/calendar/v3/calendars';

export const isGoogleMeetEnabled = () => {
  const e = env();
  return Boolean(e.googleClientId && e.googleClientSecret && e.googleRefreshToken);
};

/** A short-lived access token, kept until a minute before it expires. */
let cached: { token: string; until: number } | undefined;

async function accessToken() {
  if (cached && cached.until > Date.now()) return cached.token;
  const e = env();
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: e.googleClientId!,
      client_secret: e.googleClientSecret!,
      refresh_token: e.googleRefreshToken!,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) throw new Error(`Google token refresh failed (${res.status})`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: data.access_token, until: Date.now() + (data.expires_in - 60) * 1000 };
  return cached.token;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  // sendUpdates=all: Google e-mails the candidate the invitation, the change or the cancellation.
  const sep = path.includes('?') ? '&' : '?';
  const res = await fetch(`${CALENDAR}/${encodeURIComponent(env().googleCalendarId)}/events${path}${sep}sendUpdates=all`, {
    method,
    headers: { authorization: `Bearer ${await accessToken()}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  // 410: the event was already deleted on Google's side, which is what a cancellation wants anyway.
  if (!res.ok && !(method === 'DELETE' && res.status === 410)) throw new Error(`Google Calendar ${method} failed (${res.status})`);
  return (res.status === 204 || method === 'DELETE' ? undefined : await res.json()) as T;
}

const slot = (start: Date, minutes: number) => ({
  start: { dateTime: start.toISOString() },
  end: { dateTime: new Date(start.getTime() + minutes * 60_000).toISOString() },
});

export interface MeetEventInput {
  start: Date;
  durationMinutes: number;
  candidate: { name: string; email: string };
  note?: string;
}

/** Creates the event with a Meet link and invites the candidate. Returns the link and the event id (to move or cancel it). */
export async function createMeetEvent(input: MeetEventInput) {
  const event = await call<{ id: string; hangoutLink?: string; conferenceData?: { entryPoints?: { entryPointType: string; uri: string }[] } }>(
    'POST',
    '?conferenceDataVersion=1',
    {
      summary: `Entretien ThirdEye : ${input.candidate.name}`,
      description: ['Entretien en ligne avec l\'équipe RH de ThirdEye.', input.note].filter(Boolean).join('\n\n'),
      ...slot(input.start, input.durationMinutes),
      attendees: [{ email: input.candidate.email, displayName: input.candidate.name }],
      conferenceData: { createRequest: { requestId: randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } },
      reminders: { useDefault: true },
    },
  );
  const meetUrl = event.hangoutLink ?? event.conferenceData?.entryPoints?.find((p) => p.entryPointType === 'video')?.uri;
  if (!meetUrl) throw new Error('Google Calendar created the event without a Meet link');
  return { meetUrl, eventId: event.id };
}

export async function moveMeetEvent(eventId: string, start: Date, durationMinutes: number, note?: string) {
  await call('PATCH', `/${encodeURIComponent(eventId)}`, {
    ...slot(start, durationMinutes),
    ...(note !== undefined ? { description: ['Entretien en ligne avec l\'équipe RH de ThirdEye.', note].filter(Boolean).join('\n\n') } : {}),
  });
}

export async function cancelMeetEvent(eventId: string) {
  await call('DELETE', `/${encodeURIComponent(eventId)}`);
}
