import { env } from '@/lib/env';
import { HttpError } from '@/lib/http/errors';
import { route } from '@/lib/http/route';
import { buildOpenApi } from '@/lib/openapi/build';

export const GET = route({ summary: 'OpenAPI document', access: 'public', hidden: true }, async () => {
  if (!env().swaggerEnabled) throw new HttpError(404);
  return buildOpenApi();
});
