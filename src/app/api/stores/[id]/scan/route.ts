import { Role } from '@/lib/auth/roles';
import { HttpError } from '@/lib/http/errors';
import { route } from '@/lib/http/route';
import { attachScanBody, scanUploadResponse, storeResponse } from '@/lib/stores/schemas';
import { attachScan, removeScan, scanMode } from '@/lib/stores/service';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  {
    summary: 'How to upload a 3D scan',
    description: '`blob`: upload with Vercel Blob through the token route; `local`: PUT the file to the scan file route (development only). 503 when this server takes no uploads.',
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    response: scanUploadResponse,
  },
  async () => {
    const mode = scanMode();
    if (!mode) throw new HttpError(503, 'Scan uploads are not set up on this server', 'SCAN_STORAGE_MISSING');
    return { mode };
  },
);

export const PATCH = route(
  {
    summary: "Attach an uploaded 3D scan to a store",
    description: "After the upload: the file's URL (this store's folder in Vercel Blob, or its local file in development), format and size. Replaces the previous scan; alignment and stand spots start over.",
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    body: attachScanBody,
    response: storeResponse,
  },
  async ({ user, params, body }) => attachScan(user, params.id, body),
);

export const DELETE = route(
  {
    summary: "Remove a store's 3D scan",
    description: 'Who uploaded it or who added the store (404 for anyone else). The store is drawn again.',
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    response: storeResponse,
  },
  async ({ user, params }) => removeScan(user, params.id),
);
