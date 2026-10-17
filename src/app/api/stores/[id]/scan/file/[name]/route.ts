import { createReadStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { HttpError } from '@/lib/http/errors';
import { route } from '@/lib/http/route';
import { MAX_SCAN_BYTES } from '@/lib/stores/schemas';
import { SCAN_FILE, scanMode } from '@/lib/stores/service';
import { Store } from '@/models/Store';

// Development only: without a Vercel Blob token, scans are kept on the local disk (.data/scans, git-ignored).
const fileParams = z.strictObject({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'must be a 24-character hex id'),
  name: z.string().regex(SCAN_FILE, 'must be <name>.<spz|ply|splat|ksplat|glb>'),
});
const folder = (id: string) => join(process.cwd(), '.data', 'scans', id);

function localOnly() {
  if (scanMode() !== 'local') throw new HttpError(404, 'Not Found');
}

export const PUT = route(
  {
    summary: 'Upload a 3D scan file (development only)',
    description: 'The raw file as the request body, at most 300 MB, into this store\'s local folder. 404 when the server stores scans in Vercel Blob or in production. Then attach it with PATCH /api/stores/{id}/scan.',
    access: [Role.PROJECT_MANAGER],
    params: fileParams,
    hidden: true,
  },
  async ({ req, params }) => {
    localOnly();
    if (!(await Store.exists({ _id: params.id }))) throw new HttpError(404, 'Not Found');
    if (!req.body) throw new HttpError(400, 'The file is missing');
    const declared = Number(req.headers.get('content-length') ?? 0);
    if (declared > MAX_SCAN_BYTES) throw new HttpError(413, 'File too large');
    await mkdir(folder(params.id), { recursive: true });
    const target = join(folder(params.id), params.name);
    const part = `${target}.part`;
    let size = 0;
    const limited = Readable.fromWeb(req.body as import('node:stream/web').ReadableStream).on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_SCAN_BYTES) limited.destroy(new HttpError(413, 'File too large'));
    });
    try {
      await pipeline(limited, createWriteStream(part));
      await rename(part, target);
    } catch (e) {
      await rm(part, { force: true });
      throw e instanceof HttpError ? e : new HttpError(400, 'Upload interrupted');
    }
    return { url: `${req.nextUrl.origin}/api/stores/${params.id}/scan/file/${params.name}`, size };
  },
);

export const GET = route(
  {
    summary: 'A local 3D scan file (development only)',
    description: 'Serves a scan kept on the local disk. 404 in production or when scans are in Vercel Blob.',
    access: [Role.PROJECT_MANAGER],
    params: fileParams,
    hidden: true,
  },
  async ({ params }) => {
    localOnly();
    const path = join(folder(params.id), params.name);
    const info = await stat(path).catch(() => null);
    if (!info?.isFile()) throw new HttpError(404, 'Not Found');
    const body = Readable.toWeb(createReadStream(path)) as unknown as ReadableStream;
    return new Response(body, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(info.size), 'Cache-Control': 'private, max-age=3600' } });
  },
);
