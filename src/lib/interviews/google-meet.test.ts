import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const settings = { googleClientId: 'id', googleClientSecret: 'secret', googleRefreshToken: 'refresh', googleCalendarId: 'primary' };
vi.mock('@/lib/env', () => ({ env: () => settings }));

const { cancelMeetEvent, createMeetEvent, isGoogleMeetEnabled, moveMeetEvent } = await import('./google-meet');

type Call = { url: string; init: RequestInit };
let calls: Call[];

/** Answers the token refresh, then the given Calendar responses in order. */
function mockGoogle(...responses: Response[]) {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.startsWith('https://oauth2.googleapis.com/token')) return Response.json({ access_token: 'access', expires_in: 3600 });
      return responses.shift() ?? new Response(null, { status: 500 });
    }),
  );
}

const start = new Date('2026-11-20T09:00:00.000Z');

describe('Google Meet links for HR interviews', () => {
  beforeEach(() => Object.assign(settings, { googleClientId: 'id', googleClientSecret: 'secret', googleRefreshToken: 'refresh' }));
  afterEach(() => vi.unstubAllGlobals());

  it('is on only when the three Google settings are there', () => {
    expect(isGoogleMeetEnabled()).toBe(true);
    settings.googleRefreshToken = '';
    expect(isGoogleMeetEnabled()).toBe(false);
  });

  it('creates a calendar event with a Meet link and invites the candidate', async () => {
    mockGoogle(Response.json({ id: 'evt1', hangoutLink: 'https://meet.google.com/abc-defg-hij' }));
    const r = await createMeetEvent({ start, durationMinutes: 45, candidate: { name: 'Sami', email: 'sami@test.dev' }, note: 'Bonne chance' });
    expect(r).toEqual({ meetUrl: 'https://meet.google.com/abc-defg-hij', eventId: 'evt1' });

    const create = calls.find((c) => c.url.includes('/calendar/v3/'))!;
    expect(create.url).toContain('/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all');
    expect(create.init.method).toBe('POST');
    expect((create.init.headers as Record<string, string>).authorization).toBe('Bearer access');
    const body = JSON.parse(String(create.init.body));
    expect(body.start.dateTime).toBe('2026-11-20T09:00:00.000Z');
    expect(body.end.dateTime).toBe('2026-11-20T09:45:00.000Z');
    expect(body.attendees).toEqual([{ email: 'sami@test.dev', displayName: 'Sami' }]);
    expect(body.conferenceData.createRequest.conferenceSolutionKey.type).toBe('hangoutsMeet');
    expect(body.description).toContain('Bonne chance');
  });

  it('fails when Google creates the event without a Meet link', async () => {
    mockGoogle(Response.json({ id: 'evt2' }));
    await expect(createMeetEvent({ start, durationMinutes: 30, candidate: { name: 'A', email: 'a@test.dev' } })).rejects.toThrow('without a Meet link');
  });

  it('moves and cancels the event, telling the candidate', async () => {
    mockGoogle(Response.json({ id: 'evt1' }), new Response(null, { status: 204 }));
    await moveMeetEvent('evt1', start, 60);
    await cancelMeetEvent('evt1');
    const [move, cancel] = calls.filter((c) => c.url.includes('/calendar/v3/'));
    expect(move.init.method).toBe('PATCH');
    expect(move.url).toContain('/events/evt1?sendUpdates=all');
    expect(JSON.parse(String(move.init.body)).end.dateTime).toBe('2026-11-20T10:00:00.000Z');
    expect(cancel.init.method).toBe('DELETE');
  });

  it('accepts a cancellation of an event Google already deleted', async () => {
    mockGoogle(new Response(null, { status: 410 }));
    await expect(cancelMeetEvent('gone')).resolves.toBeUndefined();
  });
});
