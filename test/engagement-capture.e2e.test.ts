import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as assistedR from '@/app/api/engagement/sessions/[id]/assisted/route';
import * as captureR from '@/app/api/engagement/sessions/[id]/capture/route';
import { connectDb } from '@/lib/db';
import type { AssistedResult } from '@/lib/engagement/assisted';
import { addEntry, adopt, applyResults, counts, discardEntry, emptyState, toUpload, type CaptureState } from '@/lib/engagement/capture-store';
import { EngagementResponse } from '@/models/EngagementResponse';
import type { Client } from './helpers';
import { brandWorld, initModels, liveSession, loginAs, uuid, wipe } from './engagement-helpers';

// Integration: the device-side queue logic (the same pure functions the capture screen uses) driven against the real upload route.
delete process.env.GROQ_API_KEY;
beforeAll(async () => {
  await connectDb();
  await initModels();
});
afterAll(() => mongoose.disconnect());
beforeEach(wipe);

const upload = async (c: Client, sessionId: string, state: CaptureState, max = 50): Promise<{ state: CaptureState; status: number }> => {
  const batch = toUpload(state, max);
  const r = await c.call(assistedR.POST, 'POST', '', { params: { id: sessionId }, body: { entries: batch.map(({ entryId, surveyId, variantKey, capturedAt, answers }) => ({ entryId, surveyId, variantKey, capturedAt, answers })) } });
  return r.status === 200 ? { state: applyResults(state, r.body.results as AssistedResult[]), status: 200 } : { state, status: r.status };
};
const typed = (surveyId: string, over: Record<string, unknown> = {}) => ({ entryId: uuid(), surveyId, variantKey: null, capturedAt: new Date(Date.now() - 30_000).toISOString(), answers: { overall: 5 }, ...over });

describe('capture queue against the server', () => {
  it('keeps entries while offline, uploads them in order once, and empties itself', async () => {
    const w = await brandWorld();
    const s = await liveSession(w);
    const p = await loginAs(w.promoter.email);
    const def = (await p.call(captureR.GET, 'GET', '', { params: { id: s.id } })).body;
    let state: CaptureState = { ...emptyState(String(w.promoter._id), s.id), definition: def };
    // "offline": three entries typed, nothing uploaded
    const older = typed(def.variants[0].surveyId, { capturedAt: new Date(Date.now() - 120_000).toISOString() });
    for (const e of [typed(def.variants[0].surveyId), older, typed(def.variants[0].surveyId)]) state = addEntry(state, e);
    expect(counts(state)).toEqual({ pending: 3, rejected: 0 });
    expect(await EngagementResponse.countDocuments()).toBe(0);
    expect(toUpload(state, 50)[0].entryId).toBe(older.entryId); // oldest first
    // "back online"
    const sent = await upload(p, s.id, state);
    expect(sent.status).toBe(200);
    expect(counts(sent.state)).toEqual({ pending: 0, rejected: 0 });
    expect(await EngagementResponse.countDocuments({ source: 'assisted' })).toBe(3);
    // syncing again changes nothing
    expect((await upload(p, s.id, sent.state)).state.entries).toEqual([]);
  });

  it('a failed upload loses nothing: the same entries are sent again and never duplicate', async () => {
    const w = await brandWorld();
    const s = await liveSession(w);
    const p = await loginAs(w.promoter.email);
    let state = emptyState(String(w.promoter._id), s.id);
    for (let i = 0; i < 3; i++) state = addEntry(state, typed(w.survey.id));
    // the network drops after the server stored the batch but before the device saw the answer
    const first = await upload(p, s.id, state);
    expect(await EngagementResponse.countDocuments()).toBe(3);
    const lost = state; // the device never got the results, so its queue is unchanged
    const retry = await upload(p, s.id, lost);
    expect(retry.state.entries).toEqual([]);
    expect(await EngagementResponse.countDocuments()).toBe(3);
    expect(first.status).toBe(200);
  });

  it('keeps a refused entry with its reason, uploads the rest, and lets the person discard it', async () => {
    const w = await brandWorld();
    const s = await liveSession(w);
    const p = await loginAs(w.promoter.email);
    let state = emptyState(String(w.promoter._id), s.id);
    const bad = typed(w.survey.id, { answers: { overall: 9 } });
    state = addEntry(addEntry(state, typed(w.survey.id)), bad);
    state = (await upload(p, s.id, state)).state;
    expect(state.entries).toHaveLength(1);
    expect(state.entries[0]).toMatchObject({ entryId: bad.entryId, status: 'rejected', reason: 'ANSWERS_INVALID' });
    expect(toUpload(state, 50)).toEqual([]); // a refused entry is not retried in a loop
    expect(discardEntry(state, bad.entryId).entries).toEqual([]);
  });

  it('splits large queues into batches the server accepts', async () => {
    const w = await brandWorld();
    const s = await liveSession(w);
    const p = await loginAs(w.promoter.email);
    let state = emptyState(String(w.promoter._id), s.id);
    for (let i = 0; i < 120; i++) state = addEntry(state, typed(w.survey.id));
    for (let guard = 0; guard < 5 && counts(state).pending > 0; guard++) {
      const r = await upload(p, s.id, state, 50);
      expect(r.status).toBe(200);
      state = r.state;
    }
    expect(counts(state).pending).toBe(0);
    expect(await EngagementResponse.countDocuments()).toBe(120);
  });

  it('never shows one account\'s stored entries to another', () => {
    const mine = addEntry(emptyState('user-1', 'sess-1'), typed('s'.repeat(24)));
    expect(adopt(mine, 'user-1', 'sess-1').entries).toHaveLength(1);
    expect(adopt(mine, 'user-2', 'sess-1').entries).toEqual([]);
    expect(adopt(mine, 'user-1', 'sess-2').entries).toEqual([]);
    expect(adopt({ garbage: true }, 'user-1', 'sess-1').entries).toEqual([]);
    expect(adopt(undefined, 'user-1', 'sess-1').definition).toBeNull();
  });
});
