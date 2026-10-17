import { handleUpload } from '@vercel/blob/client';
import { Role } from '@/lib/auth/roles';
import { env } from '@/lib/env';
import { HttpError } from '@/lib/http/errors';
import { route } from '@/lib/http/route';
import { blobTokenBody, MAX_SCAN_BYTES } from '@/lib/stores/schemas';
import { checkScanUpload } from '@/lib/stores/service';
import { idParams } from '@/lib/users/schemas';

export const POST = route(
  {
    summary: 'Vercel Blob upload token for a 3D scan',
    description:
      "The handshake of Vercel Blob's client upload: a short-lived token to send one scan file (.spz, .ply, .splat, .ksplat or .glb, at most 300 MB) straight from the browser into this store's folder. Then attach it with PATCH /api/stores/{id}/scan.",
    access: [Role.PROJECT_MANAGER],
    params: idParams,
    body: blobTokenBody,
  },
  async ({ req, params, body }) => {
    const token = env().blobToken;
    if (!token) throw new HttpError(503, 'Scan uploads are not set up on this server', 'SCAN_STORAGE_MISSING');
    await checkScanUpload(params.id, body.payload.pathname);
    return handleUpload({
      token,
      request: req,
      body,
      onBeforeGenerateToken: async () => ({
        allowedContentTypes: ['application/octet-stream', 'model/gltf-binary'],
        maximumSizeInBytes: MAX_SCAN_BYTES,
        addRandomSuffix: true,
      }),
    });
  },
);
