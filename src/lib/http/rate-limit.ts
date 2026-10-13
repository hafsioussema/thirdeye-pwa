import { RateLimit } from '@/models/RateLimit';
import { HttpError } from './errors';

/** Fixed-window limiter backed by MongoDB, so it holds across app instances. Throws 429 when over the limit. */
export async function rateLimit(key: string, max: number, windowSec: number) {
  if (process.env.RATE_LIMIT_DISABLED === 'true') return;
  const bucket = Math.floor(Date.now() / (windowSec * 1000));
  const update = {
    $inc: { count: 1 },
    $setOnInsert: { expiresAt: new Date((bucket + 1) * windowSec * 1000 + 60_000) },
  };
  const hit = () => RateLimit.findOneAndUpdate({ key: `${key}:${bucket}` }, update, { upsert: true, returnDocument: 'after' });
  let doc;
  try {
    doc = await hit();
  } catch (e) {
    if ((e as { code?: number }).code !== 11000) throw e; // two first hits raced on the unique index: retry once
    doc = await hit();
  }
  if (doc.count > max) throw new HttpError(429, 'Too many requests', 'RATE_LIMITED');
}
