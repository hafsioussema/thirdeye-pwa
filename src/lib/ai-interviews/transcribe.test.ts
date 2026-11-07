import { afterEach, describe, expect, it, vi } from 'vitest';

const settings = { groqApiKey: 'key', groqModel: 'model' };
vi.mock('@/lib/env', () => ({ env: () => settings }));

const { analyzeAnswers, transcribe } = await import('./ai');

const audio = new Uint8Array([1, 2, 3]);
const ok = (text: string) => Response.json({ text });

/** Answers Whisper's calls in order; a thrown value stands for a network failure. */
function mockWhisper(...replies: (Response | Error)[]) {
  const mock = vi.fn(async () => {
    const reply = replies.shift();
    if (!reply || reply instanceof Error) throw reply ?? new Error('no more replies');
    return reply;
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

describe('Whisper transcription of an answer', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('tries again after a network failure and a quota error', async () => {
    const fetch = mockWhisper(new TypeError('fetch failed'), new Response(null, { status: 429 }), ok('Je suis animatrice depuis deux ans.'));
    expect(await transcribe(audio, 'video/webm')).toBe('Je suis animatrice depuis deux ans.');
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('gives up with null, which is not the same as nobody speaking', async () => {
    const fetch = mockWhisper(new TypeError('fetch failed'), new TypeError('fetch failed'), new TypeError('fetch failed'));
    expect(await transcribe(audio, 'video/webm')).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(3);
    mockWhisper(ok("Sous-titrage ST' 501"));
    expect(await transcribe(audio, 'video/webm')).toBe(''); // heard, nothing said
  });

  it('does not retry a refused file, and honours a single attempt', async () => {
    const refused = mockWhisper(new Response(null, { status: 400 }));
    expect(await transcribe(audio, 'video/webm')).toBeNull();
    expect(refused).toHaveBeenCalledTimes(1);
    const once = mockWhisper(new TypeError('fetch failed'));
    expect(await transcribe(audio, 'video/webm', 1)).toBeNull();
    expect(once).toHaveBeenCalledTimes(1);
  });
});

describe('Analysis with an answer that could not be transcribed', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('gives no score and calls no model', async () => {
    const fetch = mockWhisper();
    const offer = { title: 'Animation', description: '', skills: [], minLevel: 'BEGINNER' };
    const analysis = await analyzeAnswers(offer, [
      { index: 0, question: 'Q1', transcript: 'Une vraie réponse assez longue.', durationSeconds: 30 },
      { index: 1, question: 'Q2', transcript: '', durationSeconds: 40, failed: true },
    ]);
    expect(analysis).toMatchObject({ incomplete: true, source: 'RULES', overall: 0 });
    expect(analysis.perQuestion.every((q) => q.score === undefined)).toBe(true);
    expect(analysis.summary).toContain('1 réponse(s) sur 2');
    expect(fetch).not.toHaveBeenCalled();
  });
});
