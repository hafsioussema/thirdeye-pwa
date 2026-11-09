import { Role } from '@/lib/auth/roles';
import { scanReceipt } from '@/lib/campaigns/receipt-scan';
import { scanReceiptResponse } from '@/lib/campaigns/schemas';
import { RECEIPT_MAX_BYTES } from '@/lib/campaigns/types';
import { HttpError } from '@/lib/http/errors';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Scan an expense receipt or invoice using AI Vision',
    description:
      'Uploads a receipt image (JPEG, PNG, WebP) or PDF (up to 5 MB) and uses AI Vision (Gemini / AI SDK) to automatically extract the amount in TND, expense date, suggested supplier, reference, and category to prefill the expense form. 413 `RECEIPT_TOO_LARGE`, 415 `RECEIPT_TYPE`, 409 `CAMPAIGN_ARCHIVED`.',
    access: [Role.COMPANY],
    params: idParams,
    response: scanReceiptResponse,
  },
  async ({ req, user, params }) => {
    if (Number(req.headers.get('content-length') ?? 0) > RECEIPT_MAX_BYTES + 64 * 1024) {
      throw new HttpError(413, 'Receipt is larger than 5 MB', 'RECEIPT_TOO_LARGE');
    }
    const form = await req.formData().catch(() => {
      throw new HttpError(400, 'Body must be multipart/form-data');
    });
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) {
      throw new HttpError(400, 'file: a non-empty file is required');
    }
    return scanReceipt(user, params.id, file);
  },
);
