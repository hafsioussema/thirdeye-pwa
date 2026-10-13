import { z } from 'zod';
import { GUARDED, type GuardedHandler } from '../http/route';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '../auth/cookies';
import { registry } from './registry';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
type Json = Record<string, unknown>;

function jsonSchema(schema: z.ZodType): Json {
  try {
    const out = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Json;
    delete out.$schema;
    return out;
  } catch {
    return {};
  }
}

function accessText(h: GuardedHandler) {
  const o = h[GUARDED];
  const who = o.access === 'public' ? 'public (no login)' : o.access === 'any' ? 'any logged-in role' : o.access.join(', ');
  const state =
    o.access === 'public'
      ? ''
      : o.allowRestricted
        ? ' Allowed while the account is restricted (applicant / temporary password).'
        : ' Blocked for applicants and users with a temporary password (403 `NOT_HIRED` / `PASSWORD_CHANGE_REQUIRED`).';
  return `**Access:** ${who}.${state}`;
}

/** OpenAPI 3.1 document generated from the options every route() already declares, so docs cannot drift from the code. */
export function buildOpenApi() {
  const paths: Record<string, Record<string, unknown>> = {};

  for (const { path, module } of registry) {
    const url = path.replace(/\[(\w+)\]/g, '{$1}');
    for (const method of METHODS) {
      const handler = module[method] as GuardedHandler | undefined;
      if (!handler) continue;
      const o = handler[GUARDED];
      if (o.hidden) continue;

      const parameters: Json[] = [];
      for (const [where, schema] of [['path', o.params], ['query', o.query]] as const) {
        const props = (schema ? (jsonSchema(schema).properties as Record<string, Json> | undefined) : undefined) ?? {};
        const required = (schema ? (jsonSchema(schema).required as string[] | undefined) : undefined) ?? [];
        for (const [name, s] of Object.entries(props)) parameters.push({ name, in: where, required: where === 'path' || required.includes(name), schema: s });
      }

      const status = String(o.status ?? 200);
      const responses: Record<string, unknown> = {
        [status]: o.response
          ? { description: 'Success', content: { 'application/json': { schema: jsonSchema(o.response) } } }
          : { description: 'Success' },
      };
      if (o.body || o.query || o.params) responses['400'] = { description: 'Validation failed (unknown fields are rejected)' };
      if (o.access !== 'public') {
        responses['401'] = { description: 'Not logged in, or session revoked' };
        responses['403'] = { description: 'Role not allowed, or restricted account (`code`: NOT_HIRED / PASSWORD_CHANGE_REQUIRED)' };
      }
      if (o.limit) responses['429'] = { description: `Rate limited (${o.limit.max} per ${o.limit.windowSec}s per IP)` };

      paths[url] ??= {};
      paths[url][method.toLowerCase()] = {
        summary: o.summary,
        description: [o.description, accessText(handler)].filter(Boolean).join('\n\n'),
        tags: [path.split('/')[2] ?? 'api'],
        ...(parameters.length && { parameters }),
        ...(o.body && { requestBody: { required: true, content: { 'application/json': { schema: jsonSchema(o.body) } } } }),
        responses,
        security: o.usesRefreshCookie ? [{ refreshCookie: [] }] : o.access === 'public' ? [] : [{ cookieAuth: [] }, { bearerAuth: [] }],
      };
    }
  }

  return {
    openapi: '3.1.0',
    info: {
      title: 'ThirdEye API',
      version: '1.0.0',
      description:
        'Cookie-based JWT auth with role-based authorization. Log in with `POST /api/auth/login`: the browser stores httpOnly cookies and "Try it out" on this page then works as that user. ' +
        'Rules: `docs/AUTH.md`.',
    },
    paths,
    components: {
      securitySchemes: {
        cookieAuth: { type: 'apiKey', in: 'cookie', name: ACCESS_COOKIE, description: 'Short-lived access JWT (httpOnly cookie set by login)' },
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Same access JWT, for non-browser clients' },
        refreshCookie: { type: 'apiKey', in: 'cookie', name: REFRESH_COOKIE, description: 'Rotating refresh token (httpOnly cookie, only sent to /api/auth/*)' },
      },
    },
  };
}
