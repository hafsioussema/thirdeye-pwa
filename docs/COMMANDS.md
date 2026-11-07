# Commands cheat sheet

Every command is run from the repository root. Conventions: Node 22+, **npm 11+** (`npm i -g npm@11`; npm 10 can crash resolving this dependency tree), Docker running.
`$PORT` is the host port from `.env` (3000 by default). The API lives under `/api`.

## First-time setup

```bash
cp .env.example .env       # then set JWT_SECRET (generator command is inside the file) and SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD
docker compose up -d mongo # MongoDB on localhost:27018 (databases are created on first use: thirdeye, thirdeye_test)
npm install
npm run seed               # creates the first ADMIN from SEED_ADMIN_*
npm run dev                # http://localhost:$PORT  (API docs: /api/docs)
```

## Run the app

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Production build (`output: standalone`) |
| `npm start` | Run the production build (copies `public/` and `.next/static` next to `.next/standalone/server.js`, as the Dockerfile does, then starts it with `.env.local`, which the standalone build does not copy); run `build` first. Needs the same env vars as dev; over plain `http://localhost` also set `COOKIE_SECURE=false`. Port 3000 is taken while the Docker app runs: `PORT=3002 COOKIE_SECURE=false npm start` |
| `docker compose up -d --build` | MongoDB + the production build in containers. App on `http://localhost:$PORT` |
| `docker compose up -d mongo` | Only MongoDB (use with `npm run dev` or the tests) |
| `npm run dev:phone` | Dev server on the fixed port 3001, reachable from a phone on the same Wi-Fi (see below) |

### Test on a phone (camera, QR scan, AR)

The phone opens the Mac by its **local name**, which does not change when the Wi-Fi gives the Mac a new IP:

1. On the Mac: `npm run dev:phone`. The Mac's name is shown by `scutil --get LocalHostName`, e.g. `Chkilis-MacBook-Pro-3`, so the address is `http://chkilis-macbook-pro-3.local:3001`. By default the dev server accepts any `*.local` name and any `192.168.x.x` address (`allowedDevOrigins` in `next.config.ts`). To allow something else (another network such as `10.0.0.x`, a fixed IP, a tunnel), set `DEV_ALLOWED_ORIGINS` in `.env`, e.g. `DEV_ALLOWED_ORIGINS=*.local,10.0.0.*,abc.trycloudflare.com`, then restart the dev server.
2. **Android, once:** the camera (QR scan) and WebXR need a secure origin. In Chrome open `chrome://flags`, enable **Insecure origins treated as secure**, add `http://chkilis-macbook-pro-3.local:3001`, then relaunch. This is never needed again unless the Mac is renamed (System Settings, General, Sharing, Local hostname) or the port changes.
3. **iPhone:** open the same address in Safari. Safari only gives the camera to HTTPS pages, so the in-app scanner does not start over this address. Scan QR labels with the iPhone's own Camera app instead: the label is a link and opens the page directly.
4. The phone and the Mac must be on the same Wi-Fi.
   * If the `.local` name does not open on the phone (older Android), use the IP shown by `ipconfig getifaddr en0` as a fallback. With the IP, the flag has to be updated whenever it changes.
   * Without Wi-Fi, use a USB cable: in Chrome on the Mac open `chrome://inspect/#devices`, then Port forwarding `3001` to `localhost:3001`. On the phone open `http://localhost:3001`; no flag is needed.

## Tests, lint, types

| Command | What it does |
|---|---|
| `npm test` | Unit tests, no database. Includes the check that every API route is guarded and documented |
| `npm run test:offline` | Chrome production offline checks on port 3100 using isolated `thirdeye_browser_test` on local MongoDB port 27017 |
| `npm run test:watch` | Unit tests in watch mode |
| `npm run test:e2e` | End-to-end tests against the `thirdeye_test` MongoDB database (`docker compose up -d mongo` first). They **delete all users/sessions** in that database |
| `npx vitest run --config ./vitest.config.e2e.mts -t "hires an applicant"` | Run e2e tests whose name matches |
| `npm run lint` | ESLint |
| `npm run typecheck` | `next typegen` + `tsc --noEmit` |

Before calling a change done: `npm run lint && npm run typecheck && npm test && npm run test:e2e`.

## Design

| Command | What it does |
|---|---|
| `npm run tokens [A\|B\|C]` | Regenerates `src/styles/tokens.css` from `scripts/design/palettes.mjs` (default direction A) |
| `npm run check:contrast` | WCAG AA check of every colour pair in every direction (also part of `npm test`) |
| `npm run icons` | Regenerates the PWA icons from `src/lib/brand.ts` |
| `http://localhost:$PORT/design` | Component sheet (404 in production) |

Design tools used (skills and MCP servers, setup and keys): [design/00-tooling.md](design/00-tooling.md). Project skills under `.claude/skills/` are not committed: reinstall with `npx -y ui-ux-pro-max-cli init --ai claude` and `npx plugins add google-labs-code/stitch-skills --scope project --target claude-code`.

## Database (MongoDB + Mongoose)

There are no migrations: Mongoose creates collections and indexes (including the unique `email` index and TTL indexes) on first connect.
When you change a schema, make it backward compatible (new optional fields with defaults) or write a one-off script under `scripts/`.

| Command | What it does |
|---|---|
| `npm run seed` | Create the first ADMIN from `SEED_ADMIN_*` (safe to re-run; never modifies an existing user) |
| `npm run seed:campaigns -- <brand email> <hypermarket email> [--promoters]` | DEV. Campaigns test data on your existing accounts: equipment for the brand, priced stands for the hypermarket; `--promoters` adds 10 demo promoters (safe to re-run) |
| `docker compose exec app node seed.mjs` | Same, inside the running container |
| `docker compose exec mongo mongosh -u thirdeye -p thirdeye --authenticationDatabase admin thirdeye` | Shell on the dev database (use `thirdeye_test` for test data) |

Reset the dev database (**destroys all dev data**): `docker compose down -v` and start again (then `npm run seed`).

## Docker

| Command | What it does |
|---|---|
| `docker compose up -d --build` | Build and start everything |
| `docker compose ps` | Container status and health |
| `docker compose logs -f app` | Follow app logs (includes the `"level":"audit"` JSON lines) |
| `docker compose logs -f mongo` | Follow MongoDB logs |
| `docker compose restart app` | Restart the app only |
| `docker compose down` | Stop and remove containers (**keeps** the database volume) |
| `docker compose down -v` | Stop and **wipe** the database volume |

The production image sets Secure cookies, which browsers only keep over HTTPS (Chrome also accepts `http://localhost`).
To click around the container over plain http in another browser, set `COOKIE_SECURE=false` in `.env`.

## Deploy (Vercel)

Every push is deployed by GitHub Actions (`.github/workflows/vercel-deploy.yml`), whoever wrote the commit:
`main` goes to production, any other branch to a preview whose link is the **Vercel preview** check on the commit or PR.
Vercel's own Git deploys are off (`vercel.json`): on the Hobby plan they block every commit the project owner did not write.

| Where | What |
|---|---|
| GitHub > Actions > Vercel deploy | Logs of each deploy; "Run workflow" redeploys a branch by hand |
| Repository secret `VERCEL_TOKEN` | The owner's token (vercel.com > Account Settings > Tokens). Without it every deploy fails at the first step |
| Vercel > Project > Settings > Environment Variables | Production and Preview variables, pulled by each deploy |

## API docs (Swagger / OpenAPI)

| URL | What |
|---|---|
| `http://localhost:$PORT/api/docs` | Swagger UI: every endpoint, who may call it, request/response shapes. Call `POST /api/auth/login` there and "Try it out" runs as that user (cookies) |
| `http://localhost:$PORT/api/openapi.json` | Raw OpenAPI JSON (feed it to a client generator such as `openapi-typescript`) |

On by default outside production; off in production unless `ENABLE_SWAGGER=true`. The document is generated from the `route()` definitions; no extra step.

## Trying the API by hand

Replace `$PORT`. Login sets httpOnly cookies, so keep a cookie jar. Writes without an `Origin` header are allowed (curl), browsers always send one.

```bash
curl -s localhost:$PORT/api/health

# log in as the seeded admin (-c saves the cookies, -b sends them)
curl -s -c /tmp/jar -X POST localhost:$PORT/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"admin@thirdeye.local","password":"<SEED_ADMIN_PASSWORD>"}'
curl -s -b /tmp/jar localhost:$PORT/api/users/me

# admin creates an HR manager with a temporary password
curl -s -b /tmp/jar -X POST localhost:$PORT/api/users -H 'content-type: application/json' \
  -d '{"email":"hr@example.com","name":"HR","password":"a-temporary-pass-123","role":"HR_MANAGER"}'

# anyone can sign up as COMPANY / PROJECT_MANAGER / SALES_PROMOTER
curl -s -c /tmp/pm -X POST localhost:$PORT/api/auth/register -H 'content-type: application/json' \
  -d '{"email":"pm@example.com","name":"Pam","password":"a-long-password-123","role":"PROJECT_MANAGER"}'

# HR lists applicants, then hires one
curl -s -b /tmp/hr "localhost:$PORT/api/users?hired=false"
curl -s -b /tmp/hr -X PATCH localhost:$PORT/api/users/<id>/hire
```

(Without `COOKIE_SECURE=false`, a production build marks cookies Secure and curl will not resend them over plain http; use `npm run dev` for hand testing.)
All endpoints and who may call them: [AUTH.md](AUTH.md#endpoints-today).

## Useful one-liners

```bash
# generate a JWT_SECRET
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"

# watch only the auth audit trail while the app runs in Docker
docker compose logs -f app | grep '"level":"audit"'

# which process is using a port
lsof -iTCP:3000 -sTCP:LISTEN
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Missing required env var JWT_SECRET` / `MONGODB_URI` (500 on every request) | Set it in `.env` (generator above). Config is validated on first request, not at build |
| `JWT_SECRET must be at least 32 characters` | Use the generator above |
| `MongoServerError: Authentication failed` | `MONGODB_URI` credentials/`authSource=admin` don't match `MONGO_USER`/`MONGO_PASSWORD`. If you changed them after the first start, run `docker compose down -v` |
| `ECONNREFUSED 127.0.0.1:27018` | `docker compose up -d mongo`, and check `MONGO_PORT` |
| Duplicate-email errors that don't happen / login finds no user in tests | The unique index wasn't built yet: the e2e suite calls `User.init()`; do the same in scripts |
| 403 `{"code":"CSRF"}` from a browser | The request's `Origin` doesn't match the app's host. Behind a proxy set `APP_ORIGIN` |
| Browser doesn't keep the cookie on a production build | Secure cookies need HTTPS; set `COOKIE_SECURE=false` only for local http |
| Every client gets 429 quickly behind a proxy | Set `TRUST_PROXY` to the number of proxies, otherwise all clients share one IP bucket |
| `/api/docs` is 404 | Swagger is off in production: set `ENABLE_SWAGGER=true` |
| Every token suddenly gets 401 | `JWT_SECRET` changed: clients must refresh or log in again |
| e2e tests wiped my data | They only touch the database in `.env.test` (`thirdeye_test`). Never point it at a real database |
| `next start` says it doesn't work with `output: standalone` | Use `npm start` (runs `.next/standalone/server.js`) |
| `npm install` fails with `edgesOut` | You are on npm 10: `npm i -g npm@11` |

## Related docs

* [../README.md](../README.md): overview and quick start
* [AUTH.md](AUTH.md): authentication, authorization, roles, how to add routes/roles
* [../AGENTS.md](../AGENTS.md): rules for AI assistants and contributors

## Digital twin browser verification

See [DIGITAL_TWIN.md](DIGITAL_TWIN.md) for import scope, editor routes and isolated database setup. `npm run test:browser` uses installed Chrome, a separate test app on port 3100, and `thirdeye_browser_test` on local MongoDB port 27017. API E2E still defaults to Docker port 27018; an explicit ignored `.env.test.local` can select the dedicated `thirdeye_test` database. Never use the development database for either suite.
