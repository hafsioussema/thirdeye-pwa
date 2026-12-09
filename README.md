# ThirdEye

Field-team management PWA for hypermarket sales promoters: missions, check-in, team map, reports and recruitment, with an offline mode.

## ▶️ Demo videos

Project manager (desktop) and promoter (phone) side by side, one working day. Click a preview to watch the full video in your browser.

<table>
  <tr><th>Horizontal 16:9 (3 min 30)</th><th>Vertical 9:16 (3 min 30)</th></tr>
  <tr>
    <td><a href="https://cdn.jsdelivr.net/gh/hafsioussema/thirdeye-pwa@e5b9c46608f23cdc9fee40fb5d13ee6aca62f4f9/docs/demo/ThirdEye_Demo_Horizontal.mp4"><img src="docs/demo/preview_horizontal.gif" width="520" alt="ThirdEye demo"></a></td>
    <td><a href="https://cdn.jsdelivr.net/gh/hafsioussema/thirdeye-pwa@e5b9c46608f23cdc9fee40fb5d13ee6aca62f4f9/docs/demo/ThirdEye_Demo_Vertical.mp4"><img src="docs/demo/preview_vertical.gif" width="220" alt="ThirdEye vertical demo"></a></td>
  </tr>
</table>

▶️ Watch: [Horizontal](https://cdn.jsdelivr.net/gh/hafsioussema/thirdeye-pwa@e5b9c46608f23cdc9fee40fb5d13ee6aca62f4f9/docs/demo/ThirdEye_Demo_Horizontal.mp4) · [Vertical](https://cdn.jsdelivr.net/gh/hafsioussema/thirdeye-pwa@e5b9c46608f23cdc9fee40fb5d13ee6aca62f4f9/docs/demo/ThirdEye_Demo_Vertical.mp4)

**Shown in the demo:** briefs and stand photos · offline check-out synced when back online · end-of-day report vs goal · absences, day swaps and availability · geofenced check-in with distance alerts · stand inspection · replacing a no-show · team briefs with read receipts · week planner and staffing from a job offer · hours approval for payroll · mission summary PDF and evaluation · reports and CSV export · role-based access · team map with the nearest free promoters.

---

Next.js (App Router) + MongoDB (Mongoose) with JWT authentication and role-based authorization
(Admin, Hypermarket, Company, Project Manager, Sales Promoter, HR Manager).
Admins add Hypermarkets and HR Managers; Companies, Project Managers and Sales Promoters sign up themselves, and Project Managers / Sales Promoters get access once an HR Manager hires them.

**Auth/authorization guide for devs and AI assistants: [docs/AUTH.md](docs/AUTH.md)**  
**API docs (Swagger UI): `http://localhost:$PORT/api/docs`** (on outside production)  
**All commands (run, test, database, Docker, troubleshooting): [docs/COMMANDS.md](docs/COMMANDS.md)**  
**Design (direction, tokens, screens, Stitch review): [docs/design/](docs/design/)**  
**Recruitment feature docs: [docs/Recrutement et ressources humaines/](docs/Recrutement%20et%20ressources%20humaines/)** (T1-T4: profile, offers, applications, matching)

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

## Screens

French UI, light and dark, installable PWA (phone and desktop): landing `/`, `/connexion`, `/inscription`, `/changer-mot-de-passe`, `/profil` (applicants), and the signed-in app under `/app` (dashboard, missions with GPS check-in, HR applicants, admin users). `/design` is the component sheet (dev only). Details: [docs/design/04-screens.md](docs/design/04-screens.md).

## Layout

```
src/app/api/      the endpoints (route.ts files, all built with route())
src/lib/auth/     tokens, cookies, passwords, login/refresh/logout, page helpers
src/lib/http/     route() guard pipeline, rate limiting, CSRF/IP helpers
src/lib/users/    user management + the data-scope rule
src/models/       Mongoose models (User, Session, RateLimit)
src/app/(auth)/   login, register, change password
src/app/(app)/    signed-in app shell and pages
src/components/   ui primitives, landing sections, app components
src/styles/       generated design tokens (npm run tokens)
messages/fr.json  all French UI text
docs/AUTH.md      how auth works and how to extend it
docs/COMMANDS.md  every command for running, testing, DB and Docker
```
