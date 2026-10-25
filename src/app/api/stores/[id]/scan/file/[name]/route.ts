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
import { MAX_LOGO_BYTES, MAX_SCAN_BYTES } from '@/lib/stores/schemas';
import { LOGO_FILE, SCAN_FILE, scanMode } from '@/lib/stores/service';
import { Store } from '@/models/CatalogStore';

// Development only: without a Vercel Blob token, scans and stand logos are kept on the local disk (.data/scans, git-ignored).
const fileParams = z.strictObject({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'must be a 24-character hex id'),
  name: z.string().refine((n) => SCAN_FILE.test(n) || LOGO_FILE.test(n), 'must be <name>.<spz|ply|splat|ksplat|glb> or logo-<name>.<png|jpg|webp>'),
});
const folder = (id: string) => join(process.cwd(), '.data', 'scans', id);
const IMAGE: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const isLogo = (name: string) => LOGO_FILE.test(name);

function localOnly() {
  if (scanMode() !== 'local') throw new HttpError(404, 'Not Found');
}

export const PUT = route(
  {
    summary: 'Upload a 3D scan or a stand logo (development only)',
    description: 'The raw file as the request body (a scan up to 300 MB, a logo up to 2 MB) into this store\'s local folder. 404 when the server stores files in Vercel Blob or in production. Then attach it with PATCH /api/stores/{id}/scan or PATCH /api/stores/{id}/stands/{standId}.',
    access: [Role.PROJECT_MANAGER],
    params: fileParams,
    hidden: true,
  },
  async ({ req, params }) => {
    localOnly();
    if (!(await Store.exists({ _id: params.id }))) throw new HttpError(404, 'Not Found');
    if (!req.body) throw new HttpError(400, 'The file is missing');
    const max = isLogo(params.name) ? MAX_LOGO_BYTES : MAX_SCAN_BYTES;
    const declared = Number(req.headers.get('content-length') ?? 0);
    if (declared > max) throw new HttpError(413, 'File too large');
    await mkdir(folder(params.id), { recursive: true });
    const target = join(folder(params.id), params.name);
    const part = `${target}.part`;
    let size = 0;
    const limited = Readable.fromWeb(req.body as import('node:stream/web').ReadableStream).on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > max) limited.destroy(new HttpError(413, 'File too large'));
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
    summary: 'A local 3D scan or stand logo (development only)',
    description: 'Serves a file kept on the local disk. 404 in production or when files are in Vercel Blob.',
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
    return new Response(body, { headers: { 'Content-Type': isLogo(params.name) ? IMAGE[params.name.split('.').pop()!.toLowerCase()] : 'application/octet-stream', 'Content-Length': String(info.size), 'Cache-Control': 'private, max-age=3600' } });
  },
);
