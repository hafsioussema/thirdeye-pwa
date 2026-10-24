// Browser-side helper for our own API. Cookies carry the session, so there is nothing to store here.
export type ApiResult<T = unknown> = { ok: boolean; status: number; data: T; network?: boolean };

/** JSON bodies are serialised; a FormData body (file upload) is sent as is, so the browser sets the multipart boundary. */
export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<ApiResult<T>> {
  const json = init.body !== undefined && !(init.body instanceof FormData);
  try {
    const res = await fetch(path, {
      method: init.method ?? "GET",
      headers: json ? { "content-type": "application/json" } : undefined,
      body: json ? JSON.stringify(init.body) : (init.body as FormData | undefined),
      credentials: "same-origin",
    });
    const text = await res.text();
    let data: unknown = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { ok: res.ok, status: res.status, data: data as T };
  } catch {
    return { ok: false, status: 0, data: null as T, network: true };
  }
}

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
