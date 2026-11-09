import { randomBytes } from 'node:crypto';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { EngagementImage, type EngagementImageDoc } from '@/models/EngagementImage';
import { companyScope, oid } from './scope';
import { imageUrl, type Question } from './survey-schema';

/**
 * Pictures for survey questions. Only JPEG, PNG and WebP, recognised from the BYTES (never from the declared type or the file
 * name), so nothing that could run in a browser (SVG, HTML) can be stored; the browser shrinks the picture first, the server
 * only enforces the ceiling. Served to customers with no login under an unguessable key, as an inert image.
 */
export const IMAGE_MAX_BYTES = 400 * 1024;
export const IMAGES_PER_BRAND = 200;

/** The image type the bytes really are, or null. */
export function sniffImage(b: Buffer): EngagementImageDoc['contentType'] | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}

export async function uploadImage(user: Principal, base64: string) {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new HttpError(400, 'The image is not valid base64', 'IMAGE_INVALID');
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.toString('base64') !== base64) throw new HttpError(400, 'The image is not valid base64', 'IMAGE_INVALID');
  if (bytes.length === 0 || bytes.length > IMAGE_MAX_BYTES) throw new HttpError(413, `An image is at most ${IMAGE_MAX_BYTES / 1024} KB`, 'IMAGE_TOO_BIG');
  const contentType = sniffImage(bytes);
  if (!contentType) throw new HttpError(415, 'Only JPEG, PNG or WebP images are accepted', 'IMAGE_TYPE');
  if ((await EngagementImage.countDocuments(companyScope(user))) >= IMAGES_PER_BRAND) throw new HttpError(409, `At most ${IMAGES_PER_BRAND} images`, 'IMAGE_LIMIT');
  const key = randomBytes(16).toString('hex');
  await EngagementImage.create({ companyId: oid(user.id), createdBy: oid(user.id), key, contentType, size: bytes.length, data: base64 });
  audit('engagement.image.upload', { actorId: user.id, size: bytes.length });
  return { key, url: imageUrl(key), contentType, size: bytes.length };
}

/** The bytes behind a public key, or null. */
export async function publicImage(key: string): Promise<{ bytes: Buffer; contentType: string } | null> {
  if (!/^[a-f\d]{32}$/.test(key)) return null;
  const row = await EngagementImage.findOne({ key }).lean();
  if (!row) return null;
  if (row.data) return { bytes: Buffer.from(row.data, 'base64'), contentType: row.contentType };
  if (!row.bytes) return null;
  // lean() hands back a BSON Binary, not a Buffer
  const raw = row.bytes as unknown;
  const bytes = Buffer.isBuffer(raw) ? raw : Buffer.from((raw as { buffer: Uint8Array }).buffer);
  return { bytes, contentType: row.contentType };
}

/** A question may only point at pictures the SAME brand uploaded: a foreign or invented key is refused. */
export async function assertImagesOwned(user: Principal, questions: Question[]): Promise<void> {
  const keys = [...new Set(questions.flatMap((q) => (q.image ? [q.image.key] : [])))];
  if (keys.length === 0) return;
  const found = await EngagementImage.countDocuments({ $and: [{ key: { $in: keys } }, companyScope(user)] });
  if (found !== keys.length) throw new HttpError(409, 'A question uses an image that does not exist in your library', 'IMAGE_NOT_FOUND');
}
