// Browser-side helper for our own API. Cookies carry the session, so there is nothing to store here.
export type ApiResult<T = unknown> = { ok: boolean; status: number; data: T; network?: boolean };

// The access cookie lives 15 minutes. On a 401 the client refreshes once and retries (docs/AUTH.md): concurrent 401s
// wait for the same refresh, because two refreshes with one cookie look like token reuse and end the session.
let refreshing: Promise<boolean> | null = null;
export function refreshSession(): Promise<boolean> {
  refreshing ??= fetch("/api/auth/refresh", { method: "POST", credentials: "same-origin" })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** fetch for our own API that refreshes the session once on a 401 and tries again (not for the auth routes themselves). */
export async function sessionFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(path, { credentials: "same-origin", ...init });
  if (res.status !== 401 || path.startsWith("/api/auth/") || !(await refreshSession())) return res;
  return fetch(path, { credentials: "same-origin", ...init });
}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<ApiResult<T>> {
  const json = init.body !== undefined && !(init.body instanceof FormData);
  try {
    const res = await sessionFetch(path, {
      method: init.method ?? "GET",
      // A FormData body (file upload) is sent as is, so the browser sets the multipart boundary.
      headers: json ? { "content-type": "application/json" } : undefined,
      body: json ? JSON.stringify(init.body) : (init.body as FormData | undefined),
    });
    const text = await res.text();
    let data: unknown = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { ok: res.ok, status: res.status, data: data as T };
  } catch {
    return { ok: false, status: 0, data: null as T, network: true };
  }
}

/** Worth sending again later: no network, signed out, rate-limited or a server error (not a refusal of the request itself). */
export const retryLater = (r: ApiResult) => Boolean(r.network) || r.status === 401 || r.status === 403 || r.status === 429 || r.status >= 500;

export type SessionUser = { id: string; email: string; name: string; role: string; hiredAt: string | null; mustChangePassword: boolean };
export type SessionBody = { expiresIn: number; user: SessionUser };

const STAFF = ["PROJECT_MANAGER", "SALES_PROMOTER"];

/** Where an account lands after login, mirroring the server's account-state rules. */
export function homeFor(user: SessionUser): string {
  if (user.mustChangePassword) return "/changer-mot-de-passe";
  if (STAFF.includes(user.role) && !user.hiredAt) return "/profil";
  return "/app";
}

/** Only same-site paths: `next` comes from the URL, so never follow it to another origin. */
export function safeNext(next: string | null): string | null {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : null;
}
