import { Readable } from 'node:stream';
import { Role } from '@/lib/auth/roles';
import { attachReceipt, getReceipt, removeReceipt } from '@/lib/campaigns/expenses';
import { budgetResponse, expenseParams } from '@/lib/campaigns/schemas';
import { RECEIPT_MAX_BYTES } from '@/lib/campaigns/types';
import { HttpError } from '@/lib/http/errors';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: "Download an expense's receipt",
    description: 'The file itself (JPEG, PNG, WebP or PDF), shown inline. 404 when the expense has no receipt.',
    access: [Role.COMPANY],
    params: expenseParams,
  },
  async ({ user, params }) => {
    const r = await getReceipt(user, params.id, params.expenseId);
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

export const PUT = route(
  {
    summary: 'Attach a receipt to an expense',
    description:
      'multipart/form-data with one `file` field: a JPEG, PNG, WebP image or a PDF, at most 5 MB (checked from the bytes, not the name). ' +
      'Replaces any previous receipt. 413 `RECEIPT_TOO_LARGE`, 415 `RECEIPT_TYPE`, 409 `CAMPAIGN_ARCHIVED`. Returns the new budget picture.',
    access: [Role.COMPANY],
    params: expenseParams,
    response: budgetResponse,
  },
  async ({ req, user, params }) => {
    // Refuse an oversized upload before buffering it (the multipart envelope adds a few hundred bytes).
    if (Number(req.headers.get('content-length') ?? 0) > RECEIPT_MAX_BYTES + 64 * 1024) {
      throw new HttpError(413, 'Receipt is larger than 5 MB', 'RECEIPT_TOO_LARGE');
    }
    const form = await req.formData().catch(() => {
      throw new HttpError(400, 'Body must be multipart/form-data');
    });
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) throw new HttpError(400, 'file: a non-empty file is required');
    return attachReceipt(user, params.id, params.expenseId, file);
  },
);

export const DELETE = route(
  {
    summary: "Remove an expense's receipt",
    description: '404 when there is none, 409 `CAMPAIGN_ARCHIVED` on an archived campaign. Returns the new budget picture.',
    access: [Role.COMPANY],
    params: expenseParams,
    response: budgetResponse,
  },
  async ({ user, params }) => removeReceipt(user, params.id, params.expenseId),
);
