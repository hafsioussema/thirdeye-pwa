import { NextRequest } from 'next/server';
import { hashPassword } from '@/lib/auth/password';
import type { Role } from '@/lib/auth/roles';
import { User } from '@/models/User';

export const PASSWORD = 'correct-horse-battery';

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
export interface Reply {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  setCookies: string[];
  headers: Headers;
}

/** A browser stand-in: keeps a cookie jar and calls route handlers directly (no HTTP server needed). */
export class Client {
  jar: Record<string, string> = {};

  get token() {
    return this.jar.access_token;
  }

  async call(
    handler: Handler,
    method: string,
    path: string,
    opts: { body?: unknown; form?: FormData; params?: Record<string, string>; bearer?: string; headers?: Record<string, string>; cookies?: boolean } = {},
  ): Promise<Reply> {
    const cookie = Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; ');
    const req = new NextRequest(`http://localhost:3000${path}`, {
      method,
      headers: {
        ...(!opts.form && { 'content-type': 'application/json' }), // FormData sets its own multipart boundary

        ...(cookie && opts.cookies !== false && { cookie }),
        ...(opts.bearer && { authorization: `Bearer ${opts.bearer}` }),
        ...opts.headers,
      },
      body: opts.form ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
    });
    const res = await handler(req, { params: Promise.resolve(opts.params ?? {}) });
    const setCookies = res.headers.getSetCookie();
    for (const sc of setCookies) {
      const [name, value = ''] = sc.split(';')[0].split('=');
      if (value === '') delete this.jar[name];
      else this.jar[name] = value;
    }
    const text = await res.text();
    return { status: res.status, body: text ? tryJson(text) : null, setCookies, headers: res.headers };
  }
}

const tryJson = (t: string) => {
  try {
    return JSON.parse(t);
  } catch {
    return t;
  }
};

export async function makeUser(role: Role, over: { email?: string; hired?: boolean; mustChangePassword?: boolean } = {}) {
  return User.create({
    email: over.email ?? `${role.toLowerCase()}@test.dev`,
    name: role,
    role,
    passwordHash: await hashPassword(PASSWORD),
    hiredAt: over.hired ? new Date() : undefined,
    mustChangePassword: over.mustChangePassword ?? false,
  });
}
