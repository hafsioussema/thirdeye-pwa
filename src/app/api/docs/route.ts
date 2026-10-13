import { env } from '@/lib/env';
import { HttpError } from '@/lib/http/errors';
import { route } from '@/lib/http/route';

// Swagger UI from a CDN: no extra dependency, and the page is dev/staging tooling (off in production by default).
const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>ThirdEye API</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css"></head>
<body><div id="ui"></div>
<script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({ url: '/api/openapi.json', dom_id: '#ui', persistAuthorization: true });</script>
</body></html>`;

export const GET = route({ summary: 'Swagger UI', access: 'public', hidden: true }, async () => {
  if (!env().swaggerEnabled) throw new HttpError(404);
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
});
