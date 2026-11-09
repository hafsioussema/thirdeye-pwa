import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureState } from '@/lib/engagement/capture-store';
import { syncCapture } from './capture-sync';

const mocked = vi.hoisted(() => ({ api: vi.fn(), load: vi.fn(), update: vi.fn() }));
vi.mock('@/lib/client/api', () => ({ api: mocked.api }));
vi.mock('./capture-storage', () => ({ loadCaptureAny: mocked.load, updateCapture: mocked.update }));
let stored: CaptureState | null;
const entry = (id: string) => ({ entryId: id, surveyId: 'survey', variantKey: null, capturedAt: '2026-11-03T12:00:00.000Z', answers: { rating: 4 }, status: 'pending' as const });
const ok = (data: unknown) => ({ ok: true, status: 200, data });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('navigator', { onLine: true });
  stored = { accountId: 'owner', sessionId: 'session', definition: null, entries: [entry('first')] };
  mocked.load.mockImplementation(async () => stored ? structuredClone(stored) : null);
  mocked.update.mockImplementation(async (account, _session, change) => {
    if (!stored || stored.accountId !== account) throw new Error('Account changed');
    stored = change(stored);
    return stored;
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('capture sync', () => {
  it('does not send while offline or under another signed-in account', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(await syncCapture('session')).toEqual({ saved: 0 });
    expect(mocked.api).not.toHaveBeenCalled();
    vi.stubGlobal('navigator', { onLine: true });
    mocked.api.mockResolvedValue(ok({ id: 'someone-else' }));
    expect(await syncCapture('session')).toEqual({ saved: 0, wrongAccount: true });
    expect(mocked.api).toHaveBeenCalledTimes(1);
    expect(stored?.entries).toHaveLength(1);
  });

  it('keeps a failed upload and retries the same entry id after an ambiguous acknowledgement', async () => {
    mocked.api.mockResolvedValueOnce(ok({ id: 'owner' })).mockResolvedValueOnce({ ok: false, status: 0, network: true });
    expect((await syncCapture('session')).error).toMatchObject({ network: true });
    expect(stored?.entries[0].entryId).toBe('first');
    mocked.api.mockResolvedValueOnce(ok({ id: 'owner' })).mockResolvedValueOnce(ok({ results: [{ entryId: 'first', status: 'duplicate' }] }));
    expect(await syncCapture('session')).toEqual({ saved: 1 });
    const posts = mocked.api.mock.calls.filter(([, options]) => options?.method === 'POST');
    expect(posts[0][1].body).toEqual(posts[1][1].body);
    expect(stored?.entries).toEqual([]);
  });

  it('preserves new answers written while an earlier batch is in flight', async () => {
    mocked.api.mockImplementation(async (_path, options) => {
      if (!options) return ok({ id: 'owner' });
      stored!.entries.push(entry('second'));
      vi.stubGlobal('navigator', { onLine: false });
      return ok({ results: [{ entryId: 'first', status: 'saved' }] });
    });
    expect(await syncCapture('session')).toEqual({ saved: 1 });
    expect(stored?.entries.map((e) => e.entryId)).toEqual(['second']);
  });

  it('keeps rejected answers with the server reason and never treats them as saved', async () => {
    mocked.api.mockResolvedValueOnce(ok({ id: 'owner' })).mockResolvedValueOnce(ok({ results: [{ entryId: 'first', status: 'rejected', reason: 'OUTSIDE_WINDOW' }] }));
    expect(await syncCapture('session')).toEqual({ saved: 0 });
    expect(stored?.entries[0]).toMatchObject({ status: 'rejected', reason: 'OUTSIDE_WINDOW' });
    expect(mocked.api).toHaveBeenCalledTimes(2);
  });

  it('deduplicates concurrent sends and cannot restore data cleared by logout', async () => {
    let finish!: (data: unknown) => void;
    const reply = new Promise((resolve) => { finish = resolve; });
    mocked.api.mockResolvedValueOnce(ok({ id: 'owner' })).mockReturnValueOnce(reply);
    const first = syncCapture('session');
    const second = syncCapture('session');
    expect(first).toBe(second);
    await vi.waitFor(() => expect(mocked.api).toHaveBeenCalledTimes(2));
    stored = null;
    finish(ok({ results: [{ entryId: 'first', status: 'saved' }] }));
    await expect(first).rejects.toThrow('Account changed');
    expect(stored).toBeNull();
  });
});
