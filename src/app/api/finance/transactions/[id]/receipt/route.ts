import { Readable } from 'node:stream';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';
import { transactionResponse } from '@/lib/finance/schemas';
import { RECEIPT_MAX_BYTES } from '@/lib/campaigns/types';
import { HttpError } from '@/lib/http/errors';
import { attachTransactionReceipt, getTransactionReceipt } from '@/lib/finance/service';

export const GET = route(
  {
    summary: 'Download transaction receipt',
    description: 'Streams the attached receipt (JPEG, PNG, WebP or PDF). 404 if no receipt exists.',
    access: [Role.COMPANY, Role.ADMIN, Role.PROJECT_MANAGER],
    params: idParams,
  },
  async ({ user, params }) => {
    const r = await getTransactionReceipt(user, params.id);
    return new Response(Readable.toWeb(r.stream) as ReadableStream, {
      headers: {
        'content-type': r.type,
        'content-length': String(r.size),
        'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(r.name)}`,
        'x-content-type-options': 'nosniff',
        'cache-control': 'private, no-store',
      },
    });
  },
);

export const POST = route(
  {
    summary: 'Upload and attach a receipt to a transaction',
    description: 'Uploads a receipt image (JPEG, PNG, WebP) or PDF (max 5 MB) to GridFS and attaches it to the transaction.',
    access: [Role.COMPANY, Role.ADMIN, Role.PROJECT_MANAGER],
    params: idParams,
    response: transactionResponse,
  },
  async ({ req, user, params }) => {
    if (Number(req.headers.get('content-length') ?? 0) > RECEIPT_MAX_BYTES + 64 * 1024) {
      throw new HttpError(413, 'Le fichier justificatif dépasse 5 Mo', 'RECEIPT_TOO_LARGE');
    }
    const form = await req.formData().catch(() => {
      throw new HttpError(400, 'Le corps de la requête doit être en multipart/form-data');
    });
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) {
      throw new HttpError(400, 'Un fichier non vide est requis');
    }
    return attachTransactionReceipt(user, params.id, file);
  },
);
