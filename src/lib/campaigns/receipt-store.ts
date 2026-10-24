import { Readable } from 'node:stream';
import mongoose, { Types } from 'mongoose';
import type { ReceiptType } from './types';

// Receipt bytes live in MongoDB GridFS, next to the data: no extra service and no extra secret.
// Only expenses.ts reads or writes here, after checking the caller's scope.
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db!, { bucketName: 'campaignReceipts' });

const startsWith = (bytes: Uint8Array, sig: number[], at = 0) => sig.every((b, i) => bytes[at + i] === b);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** The real type from the file's first bytes: the browser-sent type and the file name are not trusted. */
export function sniffType(bytes: Uint8Array): ReceiptType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8)) return 'image/webp';
  if (startsWith(bytes, ascii('%PDF-'))) return 'application/pdf';
  return null;
}

/** A file name safe to store and to send back in Content-Disposition: no path, no control characters, bounded. */
export function cleanName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? '';
  const clean = base.replace(/[\u0000-\u001f\u007f"]/g, '').trim().slice(0, 120);
  return clean || 'justificatif';
}

export async function saveReceipt(bytes: Uint8Array, name: string, type: ReceiptType): Promise<Types.ObjectId> {
  const id = new Types.ObjectId();
  await new Promise<void>((resolve, reject) => {
    Readable.from([bytes])
      .pipe(bucket().openUploadStreamWithId(id, name, { metadata: { type } }))
      .on('finish', () => resolve())
      .on('error', reject);
  });
  return id;
}

export const openReceipt = (id: Types.ObjectId) => bucket().openDownloadStream(id);

/** Deletes stored files; a file already gone is fine (the expense is the source of truth). */
export async function removeReceipts(ids: Types.ObjectId[]): Promise<void> {
  await Promise.all(ids.map((id) => bucket().delete(id).catch(() => undefined)));
}
