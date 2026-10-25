import { Readable } from 'node:stream';
import mongoose, { Types } from 'mongoose';
import type { ReceiptType } from './types';

// Files (expense receipts, contract PDFs) live in MongoDB GridFS, next to the data: no extra service, no extra secret.
// Only the services (expenses.ts, contracts.ts) read or write here, after checking the caller's scope.
export type FileBucket = 'campaignReceipts' | 'campaignContracts';
const bucket = (name: FileBucket) => new mongoose.mongo.GridFSBucket(mongoose.connection.db!, { bucketName: name });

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

export async function saveFile(bucketName: FileBucket, bytes: Uint8Array, name: string, type: string): Promise<Types.ObjectId> {
  const id = new Types.ObjectId();
  await new Promise<void>((resolve, reject) => {
    Readable.from([bytes])
      .pipe(bucket(bucketName).openUploadStreamWithId(id, name, { metadata: { type } }))
      .on('finish', () => resolve())
      .on('error', reject);
  });
  return id;
}

export const openFile = (bucketName: FileBucket, id: Types.ObjectId) => bucket(bucketName).openDownloadStream(id);

/** Deletes stored files; a file already gone is fine (the document pointing at it is the source of truth). */
export async function removeFiles(bucketName: FileBucket, ids: Types.ObjectId[]): Promise<void> {
  await Promise.all(ids.map((id) => bucket(bucketName).delete(id).catch(() => undefined)));
}

export const saveReceipt = (bytes: Uint8Array, name: string, type: ReceiptType) => saveFile('campaignReceipts', bytes, name, type);
export const openReceipt = (id: Types.ObjectId) => openFile('campaignReceipts', id);
export const removeReceipts = (ids: Types.ObjectId[]) => removeFiles('campaignReceipts', ids);

/** A stored file's bytes, e.g. to hash a contract PDF again. */
export async function readFile(bucketName: FileBucket, id: Types.ObjectId): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of openFile(bucketName, id)) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}
