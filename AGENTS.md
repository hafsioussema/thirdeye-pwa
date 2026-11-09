<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Working in thirdeye-pwa

Next.js 16 (App Router) + MongoDB/Mongoose. Start with `README.md`, then `CODEMAP.md` (architecture, modules, models, API, gotchas). **Before touching anything auth-related read `docs/AUTH.md`.**
All commands (run, test, Docker, troubleshooting) are in `docs/COMMANDS.md`.

## Non-negotiables
* Every API handler is exported through `route({ access, summary, ... }, handler)` from `src/lib/http/route.ts`. Never export a bare `GET/POST/...` function from a `route.ts`: `npm test` fails if you do. `access` is `'public'`, `'any'` or a list of roles; there is no default.
* Applicants (unhired PROJECT_MANAGER/SALES_PROMOTER) and users with a temporary password are blocked from every route by default. Set `allowRestricted: true` only on self-service routes, never on business routes.
* Who can sign up / be created by an Admin lives in `src/lib/auth/roles.ts`. Don't open sign-up to other roles in a schema.
* Identity/scope comes from `ctx.user` (the `Principal`), never from body/query/params. Filter documents by the principal inside the query (combine scope with user filters via `$and`, never spread).
* Validate input with `z.strictObject` (unknown fields are rejected); validate ids with `idParams`.
* Never return a Mongoose document or `passwordHash`; map through `toPublicUser`. Never cache users/principals (`use cache`).
* Never log or return passwords, tokens or hashes. Use `audit(...)` for privileged actions.
* Role/status are read from the DB on each request, not from the JWT. Don't put roles in the token.
* New route => add it to `src/lib/openapi/registry.ts` (the generated Swagger docs read `summary`/`response`/schemas from `route()`), and add e2e tests for an allowed role, a forbidden role and an unhired PM/SP.

## Conventions
* Env is read lazily through `env()` (`src/lib/env.ts`), so `next build` works without secrets. Don't read `process.env` elsewhere.
* Route handlers must read the request before touching the DB (the wrapper does) so `next build` never runs them.
* Use npm 11. Before finishing: `npm run lint && npm run typecheck && npm test && npm run test:e2e` (e2e needs `docker compose up -d mongo`).

## UI / design (read `docs/design/01-direction.md` and `03-foundation.md` first)
* Colours only through the semantic Tailwind tokens (`bg-primary`, `text-muted-foreground`, `bg-pop`...). No raw hex in components. Palette lives in `scripts/design/palettes.mjs`; after changing it run `npm run tokens` and `npm test` (WCAG check + token sync).
* `pop` (accent) is a fill: max one per view, text on it is `text-pop-foreground`; use `text-pop-strong` for accent-coloured text. Operable controls use `border-input`, never `border-border`.
* Every interactive element is at least 44x44px, has a visible label, keeps the focus ring, and works with keyboard. Status never relies on colour alone.
* UI text goes through `next-intl` (`messages/fr.json`), sentence case, no hard-coded French in components. Use logical utilities (`ms-/me-/ps-/pe-/start-/end-`) so RTL works later.
* Motion: transform/opacity only, honour `prefers-reduced-motion`, at most one orchestrated moment per page.
* Per-user pages (anything reading the session) set `export const instant = false;` and live under Suspense; use `requireUser`/`requireRole` from `src/lib/auth/server.ts`. Sample data is labelled "exemple" and lives in `src/lib/sample.ts`.
* Visible French copy: no em or en dashes (`test/copy.test.ts`), one label per intent ("Créer un compte", "Se connecter").
