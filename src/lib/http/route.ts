import { unstable_rethrow } from 'next/navigation';
import { type NextRequest, NextResponse } from 'next/server';
import { ZodError, type ZodType } from 'zod';
import { audit } from '../auth/audit';
import { ACCESS_COOKIE } from '../auth/cookies';
import { type Principal, principalFromToken } from '../auth/principal';
import type { Role } from '../auth/roles';
import { connectDb } from '../db';
import { clientIp, isSameOrigin } from './client';
import { HttpError } from './errors';
import { rateLimit } from './rate-limit';

/** 'public' = no login; 'any' = any logged-in role; a list = only those roles. There is no default: you must choose. */
export type Access = 'public' | 'any' | readonly Role[];

export interface RouteOptions<A extends Access, B, Q, P> {
  /** Shown in the OpenAPI docs. */
  summary: string;
  /** Shown in the OpenAPI docs; the access rule is appended automatically. */
  description?: string;
  access: A;
  /** Self-service routes only: let applicants (unhired staff) and users with a temporary password through. */
  allowRestricted?: boolean;
  /** Per-IP fixed-window limit, e.g. { name: 'login', max: 10, windowSec: 60 }. */
  limit?: { name: string; max: number; windowSec: number };
  /** Zod schemas. Build bodies with z.strictObject so unknown fields are rejected (mass assignment). */
  body?: ZodType<B>;
  query?: ZodType<Q>;
  params?: ZodType<P>;
  /** Success response schema, documentation only. */
  response?: ZodType;
  /** HTTP status of the success response, documentation only (the handler decides the real one). */
  status?: number;
  /** Cookies the route reads/sets (refresh token): documented as such. */
  usesRefreshCookie?: boolean;
  /** Leave out of the OpenAPI document. */
  hidden?: boolean;
}

export interface HandlerContext<A extends Access, B, Q, P> {
  req: NextRequest;
  ip: string;
  body: B;
  query: Q;
  params: P;
  /** null only on `access: 'public'` routes. */
  user: A extends 'public' ? null : Principal;
}

export const GUARDED = Symbol.for('thirdeye.guardedRoute');
type NextRouteContext = { params: Promise<Record<string, string>> };
export type GuardedHandler = ((req: NextRequest, ctx: NextRouteContext) => Promise<Response>) & {
  [GUARDED]: RouteOptions<Access, unknown, unknown, unknown>;
};
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * The ONLY way to export an API handler. Runs, in order: CSRF origin check -> rate limit -> authentication
 * (JWT + live session) -> role check -> restricted-account check -> input validation -> your handler.
 * Fails closed: `access` is required, and test/routes.test.ts fails if a route file exports anything not made here.
 */
export function route<A extends Access, B = undefined, Q = undefined, P = undefined>(
  opts: RouteOptions<A, B, Q, P>,
  handler: (ctx: HandlerContext<A, B, Q, P>) => Promise<unknown>,
): GuardedHandler {
  const wrapped = async (req: NextRequest, routeCtx: NextRouteContext): Promise<Response> => {
    try {
      // Read the request first: that marks the route dynamic, so `next build` never runs handlers (or touches the DB).
      const ip = clientIp(req);
      const bearer = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
      await connectDb();

      // Cookies are sent automatically by browsers, so cookie-authenticated writes must come from our own origin.
      // A Bearer token has to be added by code, so it is immune.
      if (!bearer && UNSAFE.has(req.method) && !isSameOrigin(req)) {
        audit('csrf.denied', { method: req.method, path: req.nextUrl.pathname, origin: req.headers.get('origin'), ip });
        throw new HttpError(403, 'Cross-origin request blocked', 'CSRF');
      }

      if (opts.limit) await rateLimit(`${opts.limit.name}:${ip}`, opts.limit.max, opts.limit.windowSec);

      let user: Principal | null = null;
      if (opts.access !== 'public') {
        user = await principalFromToken(bearer ?? req.cookies.get(ACCESS_COOKIE)?.value);
        if (!user) {
          audit('authn.denied', { method: req.method, path: req.nextUrl.pathname, ip });
          throw new HttpError(401, 'Unauthorized');
        }
        const deny = (reason: string, code?: string): never => {
          audit('authz.denied', { userId: user!.id, role: user!.role, method: req.method, path: req.nextUrl.pathname, reason });
          throw new HttpError(403, code ?? 'Forbidden', code);
        };
        if (opts.access !== 'any' && !opts.access.includes(user.role)) deny('role_not_allowed');
        if (!opts.allowRestricted) {
          if (user.mustChangePassword) deny('password_change_required', 'PASSWORD_CHANGE_REQUIRED');
          if (!user.isHired) deny('not_hired', 'NOT_HIRED');
        }
      }

      const params = opts.params ? opts.params.parse(await routeCtx.params) : (undefined as P);
      const query = opts.query ? opts.query.parse(Object.fromEntries(req.nextUrl.searchParams)) : (undefined as Q);
      let body = undefined as B;
      if (opts.body) {
        let raw: unknown = undefined;
        try {
          const text = await req.text();
          raw = text.trim().length > 0 ? JSON.parse(text) : {};
        } catch {
          throw new HttpError(400, 'Body must be valid JSON');
        }
        body = opts.body.parse(raw);
      }


      const result = await handler({ req, ip, body, query, params, user } as HandlerContext<A, B, Q, P>);
      return result instanceof Response ? result : NextResponse.json(result ?? null);
    } catch (e) {
      unstable_rethrow(e); // Next's own control-flow errors (prerender bail-out, redirects) must pass through
      return toErrorResponse(e);
    }
  };
  return Object.assign(wrapped, { [GUARDED]: opts as RouteOptions<Access, unknown, unknown, unknown> });
}

function toErrorResponse(e: unknown): NextResponse {
  if (e instanceof HttpError) {
    return NextResponse.json({ message: e.message, ...(e.code && { code: e.code }), ...(e.details && { details: e.details }) }, { status: e.status });
  }
  if (e instanceof ZodError) {
    return NextResponse.json(
      {
        message: e.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`),
        code: 'VALIDATION_ERROR',
        fields: [...new Set(e.issues.map((i) => String(i.path[0] ?? 'body')))],
      },
      { status: 400 },
    );
  }
  console.error('Unhandled route error', e);
  return NextResponse.json({ message: 'Internal Server Error' }, { status: 500 });
}

/** Handy response helpers for handlers. */
export const created = (data: unknown) => NextResponse.json(data, { status: 201 });
export const noContent = () => new NextResponse(null, { status: 204 });
