# Authentication & Authorization

> **Read this before adding or changing any API route or protected page.** It explains how callers are identified
> (authentication), how their permissions are decided (authorization), how accounts are created and hired,
> and what you must do for every new route.

Stack: Next.js (App Router route handlers) + Mongoose/MongoDB. Tokens: JWT (`jose`). Validation: `zod`.

## TL;DR

```
Request ─► route() wrapper (src/lib/http/route.ts) ─► your handler ─► service ─► MongoDB
            1. CSRF origin check (cookie-authenticated writes)
            2. per-IP rate limit (if the route sets `limit`)
            3. authentication: JWT + live session lookup   (who are you?)
            4. role check                                   (may this role call this route?)
            5. account-state check (hired? temp password?)  (unless allowRestricted)
            6. zod validation of params / query / body      (unknown fields rejected)
```

* **Every API handler is created with `route({ access, ... }, handler)`.** You can't forget auth: `access` is a required
  argument (`'public'`, `'any'`, or a list of roles), and `test/routes.test.ts` **fails the build** if a `route.ts` file exports
  a handler that wasn't made with `route()`.
* Accounts in a **restricted state** (unhired staff, temporary password) are blocked from every route unless it sets `allowRestricted: true`.
* The caller's identity comes from the token, **never from the request body or URL**.
* Pages use the same rules through `src/lib/auth/server.ts` (`requireUser`, `requireRole`).

## Roles and who creates whom

One role per user (`src/lib/auth/roles.ts`; import `Role` from there).

| Role | Enum | How the account is created | Starts as |
|---|---|---|---|
| Admin | `ADMIN` | `npm run seed` (first one), then another Admin via `POST /api/users` | active, **must change temp password** |
| Hypermarket | `HYPERMARKET` | Admin via `POST /api/users` | active, **must change temp password** |
| HR Manager | `HR_MANAGER` | Admin via `POST /api/users` | active, **must change temp password** |
| Company | `COMPANY` | **Self sign-up** `POST /api/auth/register` | active immediately |
| Project Manager | `PROJECT_MANAGER` | **Self sign-up** `POST /api/auth/register` | **applicant** until hired by an HR Manager |
| Sales Promoter | `SALES_PROMOTER` | **Self sign-up** `POST /api/auth/register` | **applicant** until hired by an HR Manager |

The lists live in `src/lib/auth/roles.ts` (`SELF_SIGNUP_ROLES`, `ADMIN_CREATABLE_ROLES`, `STAFF_ROLES`). Change them there, nowhere else.

### Account lifecycle

```
PM / SP:   register ─► APPLICANT ──(HR_MANAGER: PATCH /api/users/:id/hire)──► HIRED
                        can: log in, GET /api/users/me, PATCH /api/users/me/profile (skills, phone, bio), change password, log out
                        cannot: anything else (403 NOT_HIRED)       can now: their role's routes

Admin-created:   POST /api/users (temp password) ─► mustChangePassword ──(POST /api/auth/change-password)──► normal
                        can: GET /api/users/me, change password, log out
                        cannot: anything else (403 PASSWORD_CHANGE_REQUIRED)

Any user:        deactivate (ADMIN, or HR for PM/SP) ─► sessions deleted, immediate 401, cannot log in
```

Hiring takes effect on the user's **next request**, no re-login (state is read from the DB each time).

## Endpoints today

Everything lives under `/api`. Anything not `public` needs the access cookie (browser) or `Authorization: Bearer <access token>`.
Interactive docs with request/response shapes: **`/api/docs`** (see [Swagger](#swagger--openapi)).

| Method & path | Access | What it does |
|---|---|---|
| `GET /api/health` | public | Liveness + database check |
| `POST /api/auth/register` | public (5/min/IP) | `{email,name,password,role}` with `role` ∈ COMPANY / PROJECT_MANAGER / SALES_PROMOTER. Logs the user in (same response as login) |
| `POST /api/auth/login` | public (10/min/IP) | `{email,password}` → `{expiresIn, user}` + session cookies |
| `POST /api/auth/refresh` | public (cookie) | Rotates the refresh cookie, sets a new access cookie |
| `POST /api/auth/logout` | public (cookie) | Deletes this device's session, clears cookies. Idempotent |
| `POST /api/auth/logout-all` | any role, allowed while restricted | Deletes all of the user's sessions |
| `POST /api/auth/change-password` | any role, allowed while restricted | `{currentPassword,newPassword}`; clears `mustChangePassword`, signs out all *other* devices |
| `GET /api/users/me` | any role, allowed while restricted | The caller's profile (incl. `hiredAt`, `mustChangePassword`) |
| `PATCH /api/users/me/profile` | `PROJECT_MANAGER`, `SALES_PROMOTER`, allowed while restricted | Edit own `name`, `phone`, `bio`, `skills` only |
| `GET /api/profiles/me` | `PROJECT_MANAGER`, `SALES_PROMOTER`, allowed while restricted | Read the caller's professional profile |
| `PATCH /api/profiles/me` | `PROJECT_MANAGER`, `SALES_PROMOTER`, allowed while restricted | Edit professional fields and active `skillIds`; server-owned stats and career fields are rejected |
| `GET /api/profiles` | `ADMIN`, `HR_MANAGER` | Search profiles with skill, city, level, location and cursor filters (max 50) |
| `GET /api/profiles/:id` | `ADMIN`, `HR_MANAGER`, `PROJECT_MANAGER` | Read a scoped professional profile; PM sees only candidates who applied (not withdrawn) to their offers; contacts visible only for ACCEPTED applications |
| `POST /api/profiles/me/share` | `PROJECT_MANAGER`, `SALES_PROMOTER` | Enable or regenerate the public CV link; requires a hired account |
| `DELETE /api/profiles/me/share` | `PROJECT_MANAGER`, `SALES_PROMOTER` | Disable the public CV link; requires a hired account |
| `GET /api/cv/:token` | public (30/min/IP) | Read the public CV view without email or phone |
| `GET /api/skills` | any role, allowed while restricted | List active skills for profile self-service |
| `POST /api/offers` | `PROJECT_MANAGER`, `HR_MANAGER` | Create a DRAFT offer; target role is derived from the principal |
| `GET /api/offers` | `ADMIN`, `PROJECT_MANAGER`, `HR_MANAGER` | List own offers for PM/HR, or all offers for Admin |
| `GET /api/offers/:id` | `PROJECT_MANAGER`, `HR_MANAGER` | Read an owned offer |
| `PATCH /api/offers/:id` | `PROJECT_MANAGER`, `HR_MANAGER` | Edit an owned DRAFT offer |
| `POST /api/offers/:id/publish` | `PROJECT_MANAGER`, `HR_MANAGER` | Atomically publish a DRAFT offer |
| `POST /api/offers/:id/close` | `PROJECT_MANAGER`, `HR_MANAGER` | Atomically close an OPEN offer |
| `GET /api/offers/open` | `PROJECT_MANAGER`, `SALES_PROMOTER` | List OPEN offers targeting the caller's business role |
| `POST /api/offers/:id/applications` | `PROJECT_MANAGER`, `SALES_PROMOTER` | Apply to an OPEN offer; checks role match, level, hired status; calculates matching score |
| `GET /api/applications/me` | `PROJECT_MANAGER`, `SALES_PROMOTER` | List own applications with offer details and status |
| `DELETE /api/applications/:id` | owner | Withdraw own application (APPLIED or SHORTLISTED only) |
| `GET /api/offers/:id/applications/list` | owner of offer | List applications to an owned offer, sorted by score DESC |
| `GET /api/offers/:id/suggestions` | owner of offer | Get up to 20 scored candidates who haven't applied; contacts hidden |
| `PATCH /api/applications/:id/shortlist` | owner of offer | Transition APPLIED → SHORTLISTED |
| `PATCH /api/applications/:id/accept` | owner of offer | Atomic: reserve position (if OPEN and not full), transition APPLIED/SHORTLISTED → ACCEPTED, mark offer FILLED if headcount reached; 403 if offer not OPEN, 409 if full |
| `PATCH /api/applications/:id/reject` | owner of offer | Transition APPLIED/SHORTLISTED → REJECTED |
| `GET /api/users?role=&hired=` | `ADMIN` (everyone), `HR_MANAGER` (PM/SP only) | List users (max 100). `hired=false` = applicants |
| `POST /api/users` | `ADMIN` | Create `ADMIN` / `HYPERMARKET` / `HR_MANAGER` with a temporary password |
| `PATCH /api/users/:id/hire` | `HR_MANAGER` | Hire an applicant PM/SP |
| `PATCH /api/users/:id/deactivate` | `ADMIN` (anyone but self), `HR_MANAGER` (PM/SP only) | Disable the account and kill its sessions |

Module carrière, fondations T1: aucun endpoint ni écran n'est ajouté. Les compétences se chargent avec `npm run seed:skills` et les règles de paliers restent une configuration serveur en lecture seule jusqu'à l'ouverture d'une future route métier.

## How authentication works

Two credentials, both in **httpOnly cookies** (page JavaScript can never read them, so XSS can't steal them):

| | Access token | Refresh token |
|---|---|---|
| Cookie | `access_token`, `SameSite=Lax`, `Path=/` | `refresh_token`, `SameSite=Strict`, `Path=/api/auth` |
| Form | JWT (HS256) | 32 random bytes, opaque |
| Lifetime | 15 min (`ACCESS_TTL_SECONDS`) | 7 days idle (sliding) / 30 days absolute |
| Server stores | nothing | `sha256(token)` in the `sessions` collection |

Tokens are never in response bodies. Non-browser clients may send the same access JWT as `Authorization: Bearer ...`
(the header wins over the cookie and is immune to CSRF).

**Access JWT claims:** `sub` (user id), `sid` (session id), `iss`, `aud`, `iat`, `exp`. **No role in the token.**
The token is only a pointer to a session.

**On every authenticated request** (`principalFromToken` in `src/lib/auth/principal.ts`):
1. Verify signature (HS256 only), `iss`, `aud`, `exp` (`src/lib/auth/tokens.ts`).
2. Load the `Session` and `User` documents. Reject if the session is gone/expired, doesn't belong to `sub`, or the user is inactive.
3. Build the `Principal` (`id, email, role, sessionId, isHired, mustChangePassword`) from the **current** DB state.

Consequences (all intentional; two indexed reads per request is the price):
* Logout, `logout-all`, deactivation and password change take effect **immediately**, not after the 15-minute token expiry.
* Role changes, hiring and "must change password" apply to tokens already issued.
* **Never cache** the principal or user (`use cache`): a cached user would survive logout/deactivation.

### Flows

**Register** → create user (role allowlist) → run the normal login flow → cookies.

**Login** → verify password (scrypt) → create `Session` (hash of a fresh refresh token) → set both cookies.
Wrong email, wrong password, locked and inactive accounts all return the **same** `401 Invalid credentials` and take the same time.
5 consecutive failures lock the account for 15 minutes (per account, in addition to the per-IP rate limit).

**Refresh** → look up the cookie's hash → rotate (new token, old hash kept as `prevTokenHash`) → new cookies.
If a token that was **already rotated** is presented again, the session is deleted (`refresh.reuse_detected`): either the
cookie was stolen or the client raced itself. The user simply has to log in again. A failed refresh clears both cookies.

**Logout** → delete the session document (not just the cookies).

Expired sessions are also removed by MongoDB itself (TTL index on `sessions.expiresAt`).

### CSRF

Cookies are sent automatically, so a hostile site could make the browser send a write request. Defences, in order:
1. `SameSite=Lax` on the access cookie and `Strict` on the refresh cookie (cross-site POSTs don't carry them).
2. **Origin check** in `route()` for every `POST/PUT/PATCH/DELETE` without a Bearer header: if `Sec-Fetch-Site` is not
   same-origin/none, or `Origin` doesn't match the request's host (or `APP_ORIGIN`), the request gets `403 { code: "CSRF" }`.
   Requests with no `Origin` (curl, server-to-server) pass, but they also can't carry a victim's cookies.
3. JSON-only bodies (a plain HTML form can't send them).

Behind a proxy that changes the `Host` header, set `APP_ORIGIN` to the public origin (e.g. `https://app.example.com`).

### Frontend contract

* Always `fetch(url, { credentials: 'same-origin' })` (default for same-origin). Never store tokens yourself.
* Login/register/refresh responses carry `user: { id, email, name, role, hiredAt, mustChangePassword }`. Use it to route:
  `mustChangePassword` → force the change-password screen; PM/SP with `hiredAt === null` → profile/"waiting for HR" screen.
  This is UI only; the server enforces everything again.
* On a `401`: call `POST /api/auth/refresh` **once** (queue concurrent 401s behind a single refresh promise; two parallel
  refreshes with one cookie look like token reuse and end the session), then retry; if it fails, go to `/login`.
* A `403` with `body.code === 'PASSWORD_CHANGE_REQUIRED'` or `'NOT_HIRED'` means the account state changed (e.g. HR just
  hired/deactivated them): re-fetch `GET /api/users/me` and re-route. A `403` without a `code` means "your role can't do this".

### Pages (Server Components, layouts, Server Actions)

`src/lib/auth/server.ts`:

```tsx
// app/(app)/hr/page.tsx
export default function Page() {
  return <Suspense fallback={null}><Applicants /></Suspense>;   // cookies() must sit under <Suspense> (Cache Components)
}
async function Applicants() {
  const user = await requireRole([Role.HR_MANAGER]);            // no session -> /connexion, temp password -> /changer-mot-de-passe, applicant -> /profil, wrong role -> 404
  const applicants = await listUsers(user, { hired: false });   // call the service, not your own API, and pass the principal
  ...
}
```
`getCurrentUser()` returns the `Principal | null`; `requireUser({ allowRestricted })` and `requireRole(roles, { allowRestricted })`
redirect/404 for you (restricted accounts are redirected to the page that lets them out). A page can't refresh cookies while rendering, so when the 15-minute access cookie has expired the
page sees "no user": have the client call `/api/auth/refresh` and reload (or add a `proxy.ts` that redirects to a refresh route).
**UI checks hide things; they don't protect data.** Re-check in the service/route, close to the data.

## How authorization works

Three layers. Use all of them.

### 1. Role check (coarse) — declared on the route

```ts
export const GET = route({ summary: '...', access: 'public' }, ...)                  // no login
export const GET = route({ summary: '...', access: 'any' }, ...)                     // any logged-in role
export const GET = route({ summary: '...', access: [Role.ADMIN, Role.HR_MANAGER] }, ...) // only these roles
```

### 2. Account-state check — same wrapper

After the role matches, restricted accounts are rejected **unless** the route sets `allowRestricted: true`:

| State | Who | Response |
|---|---|---|
| `mustChangePassword` | admin-created users until they change the password | `403 { code: 'PASSWORD_CHANGE_REQUIRED' }` |
| not hired | `PROJECT_MANAGER` / `SALES_PROMOTER` with no `hiredAt` | `403 { code: 'NOT_HIRED' }` |

**Default for new routes is blocked.** Set `allowRestricted` only on *self-service* routes (own profile, change password, logout).
Never on business routes, and never on routes that read other people's data.

### 3. Scope / ownership (fine) — in the service / query

A role says *what kind of thing* you may do, not *which rows*. Rules:

* Take the caller from `ctx.user` (the `Principal`). **Never** accept `userId`, `companyId`, `role`... from the body/query to decide scope.
* Put the scope **in the query**, so a forgotten `if` can't leak data. The reference is `scopeFor(actor)` in
  `src/lib/users/service.ts`: ADMIN sees everyone, HR_MANAGER only PM/SP. Combine it with user-supplied filters using
  `{ $and: [scope, filters] }`, **never spread** (`{...scope, ...filters}` would let `?role=ADMIN` override the scope).
  ```ts
  // good: a row outside your scope simply doesn't exist for you
  const target = await User.findOne({ $and: [{ _id: id }, scopeFor(actor)] }).lean();
  if (!target) throw new HttpError(404);          // 404, not 403: don't reveal it exists
  ```
  ```ts
  // bad: the role check passed, so everything is trusted
  const target = await User.findById(body.id);
  ```
* When an organisation concept arrives (Hypermarket / Company as tenants): add a required `orgId` to `User` and to every
  tenant-owned collection, put `orgId` on `Principal` (`principal.ts`), and filter every query by it.
* Cross-scope actions (Admin acting on anyone) are explicit role-listed routes and must call `audit(...)`.
* IDs from URLs are validated (`idParams`) before they reach Mongo: a malformed id is a 400, never a cast error 500.

## Adding things

### A new endpoint
1. Create `src/app/api/<path>/route.ts` and export handlers **only** through `route({ access, summary, ... }, handler)`.
2. Choose `access` deliberately (`'public'` only if it truly is). Add `allowRestricted` only for self-service.
3. Describe input with zod: `body: z.strictObject({...})` (strict = unknown fields are a 400), `query`, `params` (use `idParams` for ids).
4. Put logic in `src/lib/<feature>/service.ts`; scope queries by the principal; return plain data (`toPublicUser(...)`, never a raw document).
5. Add the route to `src/lib/openapi/registry.ts` (the test tells you if you forget) and set `response`/`status` for docs.
6. Add tests in `test/*.e2e.test.ts`: an allowed role, a forbidden role, **and an unhired PM/SP** (should get `NOT_HIRED`).

```ts
// src/app/api/promotions/[id]/route.ts
export const GET = route(
  { summary: 'Get a promotion', access: [Role.SALES_PROMOTER, Role.PROJECT_MANAGER], params: idParams },
  async ({ user, params }) => getOwnedPromotion(params.id, user), // service filters by user; applicants are blocked automatically
);
```

### A new role
1. Add it to `Role` in `src/lib/auth/roles.ts`.
2. Decide how it is created and add it to `SELF_SIGNUP_ROLES`, `ADMIN_CREATABLE_ROLES` and/or `STAFF_ROLES` (if it needs hiring). If it fits none, it can't be created yet.
3. Grant it routes by adding it to the relevant `access` lists. Update the tables above and the e2e tests.
   (The Mongoose enum picks it up from `ROLES`; existing documents are unaffected.)

### Changing a user's role / status
Update the document (`isActive`, `role`, `hiredAt`); it applies on the user's next request. To force logout also delete their `sessions` (`deactivate` already does).

## Security decisions

| Topic | Decision | Why |
|---|---|---|
| Token storage | Both tokens in httpOnly cookies; not in bodies, not in JS | XSS can't exfiltrate them; Server Components can read the user |
| Password hashing | `scrypt` (Node stdlib), N=2^16 r=8 p=2, params stored in the hash | No native dependency; parameters can be raised later |
| Password policy | 12–128 chars (`src/lib/auth/schemas.ts`) | Length over complexity; max bounds hashing cost |
| Sign-up | Role allowlist in the zod schema (`z.enum(SELF_SIGNUP_ROLES)`) | A request can't register itself as ADMIN/HR/HYPERMARKET |
| Temporary passwords | Admin sets one, `mustChangePassword` blocks everything else until changed | No email service yet; the admin shouldn't know the final password |
| Hiring | `hiredAt` set only by HR via a guarded `updateOne({ hiredAt: null })` | No role self-promotion; no double hire |
| Login errors | One generic 401 + constant-time dummy hash | No account enumeration |
| Brute force | 10 logins/min/IP, 5 registers/min/IP, 5 failures ⇒ 15-min account lock | Stuffing is distributed across IPs, so per-account too |
| Rate limit store | MongoDB counters with TTL (`src/lib/http/rate-limit.ts`) | Works across instances, no extra infrastructure |
| Refresh storage | Only `sha256(token)` in the DB | A DB leak doesn't leak usable tokens |
| Refresh rotation | One-time use + reuse detection | Detects stolen cookies |
| Session lifetime | Sliding 7d, absolute 30d, TTL index cleanup | A session can't live forever |
| CSRF | SameSite cookies + Origin/Sec-Fetch-Site check + JSON bodies | See [CSRF](#csrf) |
| Mass assignment | `z.strictObject` bodies | A body can't smuggle `role`, `hiredAt`, `isActive`... |
| Hash exposure | `passwordHash` is `select: false`; responses go through `toPublicUser` | A forgotten projection can't leak it |
| Secrets | `JWT_SECRET` ≥ 32 chars, validated on first use (`src/lib/env.ts`) | App refuses to serve with a weak/missing secret |
| JWT validation | algorithm pinned to HS256, `iss` + `aud` checked | No `alg: none` / token-for-another-service attacks |
| Security headers | `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, HSTS in `next.config.ts` | Cheap defaults. A CSP needs per-request nonces: add one when you build pages |

## Audit log

Every auth decision logs one JSON line to stdout via `audit(event, fields)` (`src/lib/auth/audit.ts`, `"level":"audit"`):

`user.registered` · `user.created` (by admin) · `user.hired` · `user.deactivated` · `login.success` ·
`login.failed` (reason: `unknown_user`/`bad_password`/`locked_or_inactive`) · `login.locked` · `refresh.success` ·
`refresh.reuse_detected` · `refresh.denied` · `logout` · `logout.all` · `password.changed` · `password.change_failed` ·
`authn.denied` · `authz.denied` (`role_not_allowed`/`not_hired`/`password_change_required`) · `csrf.denied`.

Add `audit(...)` to any new privileged action. Passwords, tokens and hashes are never logged.

## Swagger / OpenAPI

* UI: `/api/docs`, JSON: `/api/openapi.json`. On outside production; off in production unless `ENABLE_SWAGGER=true`.
* The document is **generated from the `route()` options** (summary, access, zod schemas) by `src/lib/openapi/build.ts`, so it can't
  drift from the code. Each operation shows its access rule automatically.
* Log in with `POST /api/auth/login` on the page; the browser keeps the cookies and "Try it out" then runs as that user.

## Configuration

See `.env.example`. Auth-relevant: `JWT_SECRET` (required), `MONGODB_URI` (required), `ACCESS_TTL_SECONDS` (900),
`REFRESH_IDLE_DAYS` (7), `REFRESH_ABSOLUTE_DAYS` (30), `COOKIE_SECURE` (default: on in production), `APP_ORIGIN`,
`TRUST_PROXY` (number of proxies in front of the app; with 0 the client IP is "unknown", so all clients share one rate-limit bucket
unless you set it correctly), `ENABLE_SWAGGER`. `SEED_ADMIN_*` are used only by `npm run seed`.
Rotating `JWT_SECRET` invalidates all access tokens (clients silently refresh); refresh tokens survive.

## Testing

* `npm test`: unit tests, no database. Includes `test/routes.test.ts` (every route is guarded and documented).
* `npm run test:e2e`: `test/auth.e2e.test.ts` calls the real route handlers against the throwaway `thirdeye_test` MongoDB
  database (needs `docker compose up -d mongo`). Covers login, lockout, forged tokens, CSRF, rate limiting, refresh rotation +
  replay, immediate revocation, password change, sign-up (allowlist, mass assignment, duplicates), applicant gating and hiring,
  admin-created accounts, role scoping, and the OpenAPI document. A `staffProbe` route in that file stands in for a future PM/SP business route.

## Assumptions & limits

* **Company sign-up is instant**, with no Admin approval and no email verification. Anyone can create a Company account.
* **Sign-up reveals which emails exist** (`409 Email already in use`). Fixing that needs email verification.
* **Admins can create other Admins**; an Admin cannot deactivate themselves.
* Only HR hires; Admin cannot (by design: "hired by HR Manager"). There is no "un-hire": deactivate instead.
* No password-reset-by-email or MFA yet (needs an email provider). A forgotten *temporary* password means the Admin must create the account again.
* Per-role permissions beyond the user endpoints don't exist yet because there are no domain modules; this system is ready for them.
* One role per user. No tenant/organisation field yet (see layer 3).
* Deactivation sets `isActive` first and deletes sessions second (no transaction needed: authentication already rejects inactive users).
* Concurrent refreshes with one cookie end the session by design; the frontend must serialize refreshes.
* `GET /api/users` is capped at 100 documents; add cursor pagination when needed.
* Mongoose builds missing indexes (including the unique `email` index) on first connect. On a large existing collection, create indexes ahead of a deploy.

## File map

| File | Purpose |
|---|---|
| `src/lib/http/route.ts` | **`route()`**: the guard pipeline every API handler goes through |
| `src/lib/auth/principal.ts` | Access token → `Principal` (JWT + live session/user lookup) |
| `src/lib/auth/server.ts` | `getCurrentUser`, `requireUser`, `requireRole` for pages |
| `src/lib/auth/roles.ts` | Roles; who can sign up / be created by Admin / needs hiring |
| `src/lib/auth/service.ts` | Register, login, refresh rotation, logout, lockout, password change |
| `src/lib/auth/tokens.ts`, `cookies.ts`, `password.ts` | JWT, cookie settings, scrypt |
| `src/lib/auth/schemas.ts`, `src/lib/users/schemas.ts` | zod input/response schemas (password policy lives here) |
| `src/lib/users/service.ts` | User creation, hiring, deactivation, profile, `scopeFor` (the scope rule) |
| `src/lib/http/client.ts`, `rate-limit.ts`, `errors.ts` | Client IP + CSRF check, Mongo rate limiter, `HttpError` |
| `src/lib/auth/audit.ts` | Structured audit logging |
| `src/lib/openapi/*` | OpenAPI generator + route registry |
| `src/lib/env.ts` | Validated configuration |
| `src/models/*` | Mongoose models: `User`, `Session`, `RateLimit` |
| `src/app/api/**/route.ts` | The endpoints |
| `scripts/seed.ts` | Creates the first Admin |
