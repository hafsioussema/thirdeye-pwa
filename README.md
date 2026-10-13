# thirdeye-pwa

Next.js (App Router) + MongoDB (Mongoose) with JWT authentication and role-based authorization
(Admin, Hypermarket, Company, Project Manager, Sales Promoter, HR Manager).
Admins add Hypermarkets and HR Managers; Companies, Project Managers and Sales Promoters sign up themselves, and Project Managers / Sales Promoters get access once an HR Manager hires them.

**Auth/authorization guide for devs and AI assistants: [docs/AUTH.md](docs/AUTH.md)**  
**API docs (Swagger UI): `http://localhost:$PORT/api/docs`** (on outside production)  
**All commands (run, test, database, Docker, troubleshooting): [docs/COMMANDS.md](docs/COMMANDS.md)**

## Quick start (Docker)

```bash
cp .env.example .env              # then set JWT_SECRET (command is in the file) and SEED_ADMIN_* values
docker compose up -d --build      # MongoDB + app on http://localhost:${PORT:-3000}
docker compose exec app node seed.mjs   # create the first ADMIN
```

## Local development

Needs Node 22+, **npm 11+** (`npm i -g npm@11`) and Docker (for MongoDB).

```bash
cp .env.example .env              # set JWT_SECRET, SEED_ADMIN_*
docker compose up -d mongo        # MongoDB on localhost:27018
npm install
npm run seed                      # first ADMIN from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD
npm run dev                       # http://localhost:${PORT} , health: /api/health
```

| Command | Purpose |
|---|---|
| `npm test` | Unit tests (no database) |
| `npm run test:e2e` | End-to-end tests against the `thirdeye_test` database (`docker compose up -d mongo` first) |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |
| `docker compose down -v` | Stop and **wipe** the database volume |

## Layout

```
src/app/api/      the endpoints (route.ts files, all built with route())
src/lib/auth/     tokens, cookies, passwords, login/refresh/logout, page helpers
src/lib/http/     route() guard pipeline, rate limiting, CSRF/IP helpers
src/lib/users/    user management + the data-scope rule
src/models/       Mongoose models (User, Session, RateLimit)
docs/AUTH.md      how auth works and how to extend it
docs/COMMANDS.md  every command for running, testing, DB and Docker
```
