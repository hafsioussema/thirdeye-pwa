# CODEMAP: thirdeye-pwa

Orientation file for humans and AI agents (Claude, Codex). Read this first, then `AGENTS.md` (non-negotiable rules), `docs/AUTH.md` (before any auth work) and `docs/COMMANDS.md` (every command).
Snapshot: branch `main` at `c90aead` (Merge PR #19, `emna`), 642 tracked files. If code and this file disagree, the code wins; fix this file.

---

## 1. What this product is

**ThirdEye** is a French-language (plus an English area for Project Managers) installable **PWA** that connects four sides of in-store promotion in Tunisia (prices in TND):

| Side | Role | What they do |
|---|---|---|
| Venue | `HYPERMARKET` | Describes their store, draws its floor plan, defines bookable stands ("spaces") and rental offers, answers booking requests |
| Brand | `COMPANY` | Explores stores, books stands, runs campaigns with budget/expenses, signs contracts (on-chain), pays invoices, tracks equipment and deliveries |
| Field staff | `PROJECT_MANAGER` (PM, "team leader"), `SALES_PROMOTER` | PMs publish offers, run a team of promoters, inspect stores on a map/3D; promoters apply to offers, check in to missions |
| Back office | `ADMIN`, `HR_MANAGER` | Admin creates hypermarkets/HR/admins; HR hires PMs and manages staff/applicants |

The work is split into numbered "modules" originally built by different students on different branches (`origin/emna`, `oumayma-rh`, `oussema`, `rayen`, `saif`, `saif-oussema`). Their seams are visible in the code (see section 9).

| Module | Domain | Main code |
|---|---|---|
| 1 Spaces and bookings (rayen) | stores, stands, offers, booking negotiation, 3D digital twin | `lib/spaces`, `lib/layouts`, `components/spaces`, `components/layouts` |
| 2 Campaigns (emna) | campaigns, budget, expenses, contracts, invoices, AI insight | `lib/campaigns`, `components/campaigns`, `blockchain/` |
| 3 Recruitment / HR (oumayma-rh) | profiles, skills, offers, applications, matching, career levels | `lib/{profiles,offers,applications,matching,career,cv,skills,notifications,events}` |
| 4 Team leader / PM (oussema) | teams, assignments, evaluations, catalog stores, team map, 3D walk, inspections | `lib/{teams,stores}`, `components/teams` |
| 5 Logistics (saif) | equipment passport + QR, orders, delivery runs, reception, offline | `lib/logistics`, `components/logistics` |
| 6 Engagement client (jizel) | customer surveys, fixed-discount coupons, sessions at booked stands, redemption, analytics, Groq tool-calling analyst | `lib/engagement`, `components/engagement`, `docs/engagement/README.md` |

Module 6 is documented in `docs/engagement/README.md` (domain model, lifecycle rules, coupon concurrency design, public links, AI limits, seed). Short version below in the matching sections (marked **M6**).

---

## 2. Tech stack

* **Next.js 16.4** App Router, React 19.3, `cacheComponents: true`, `partialPrefetching`, `output: "standalone"`. AGENTS.md warns this Next has breaking changes: read `node_modules/next/dist/docs/` before writing Next code.
* **MongoDB 7 + Mongoose 9** (no migrations; schemas must stay backward compatible). GridFS for files (receipts, contract PDFs).
* **Auth**: `jose` JWT (HS256) in httpOnly cookies + DB-backed sessions; `zod` 4 validation everywhere.
* **UI**: Tailwind 4 + shadcn/radix primitives (`components/ui`), `next-intl` (fr default, en for PM), `next-themes`, `framer-motion`, `lucide-react`, `recharts`.
* **Maps/3D**: MapLibre (`maplibre-gl`, vendored in `public/vendor`), deck.gl, Three.js via `@react-three/fiber` + `drei`, `@sparkjsdev/spark` (Gaussian-splat scans), optional Google Photorealistic 3D Tiles / Cesium ion.
* **AI**: Vercel AI SDK (`ai`) with Groq (budget insight, campaign ideas, CV bio) and Google Gemini (delivery-note photo reading, `lib/ai/gemini.ts`). All optional: no key means the button is hidden.
* **Blockchain**: `viem` + Solidity `BookingContract` on Sepolia (`blockchain/`, Hardhat). Optional.
* **Other**: `pdf-lib` (contract PDFs), `pdfjs-dist`/`unpdf` (PDF import / CV text), `qrcode`, `barcode-detector` + `zxing-wasm` (QR scan on iPhone), `@vercel/blob` (3D scans).
* **Tests**: Vitest 5 (unit, e2e against real Mongo), Playwright (+axe) for browser/offline.

Runtime config: `src/lib/env.ts` `env()` is the only reader of `process.env` (lazy, so `next build` works without secrets). Exception: `next.config.ts` reads `DEV_ALLOWED_ORIGINS` directly.

---

## 3. Repository layout

```
AGENTS.md  CLAUDE.md(@AGENTS.md)  README.md  CODEMAP.md
docs/            AUTH.md COMMANDS.md DIGITAL_TWIN.md | design/ | logistics/ | team-leader-management/ | Recrutement et ressources humaines/
blockchain/      Hardhat project: contracts/BookingContract.sol, ignition deploy (Sepolia, chain 11155111), tests
messages/        fr.json (2204 lines, default), en.json (PM area)
public/          sw.js (service worker), icons/, vendor/{maplibre-gl-6.11.2, zxing-wasm-3.1.3} (served locally on purpose)
scripts/         seed*.ts (esbuild-bundled by npm scripts), design/ (tokens, contrast, icons), browser-server.mjs, spaces/backfill-day-locks.ts
src/app/         routes: (auth) (app) api/ design/ livraison/ reception/ offline/ profil/ + root layout, manifest, landing
src/components/  UI by domain (see section 7)
src/lib/         domain logic, services, pure helpers (see section 5)
src/models/      Mongoose models (see section 6)
src/i18n/        next-intl request config + role->locale
src/styles/tokens.css   GENERATED design tokens (npm run tokens)
test/            unit + *.e2e.test.ts + browser/ (Playwright)
```

Path alias: `@/*` -> `src/*`.

---

## 4. Request lifecycle and security model (read with docs/AUTH.md)

### API routes: `route()` in `src/lib/http/route.ts`
Every `src/app/api/**/route.ts` handler is exported as `export const GET = route({ access, summary, body?, query?, params?, response?, limit?, allowRestricted? }, handler)`. A bare exported handler fails `test/routes.test.ts`. Pipeline, in order:

1. Read request (marks route dynamic so `next build` never runs it) and `connectDb()`
2. CSRF: cookie-authenticated unsafe methods must pass `isSameOrigin` (Bearer tokens exempt)
3. Per-IP rate limit if `limit` set (`lib/http/rate-limit.ts`, Mongo `RateLimit` TTL docs)
4. Authn: `principalFromToken` (JWT -> **live** Session + User lookup; role/active/hired are read from DB, never trusted from the token)
5. Role check against `access` (`'public' | 'any' | Role[]`; no default)
6. Restricted check unless `allowRestricted`: `mustChangePassword` -> 403 `PASSWORD_CHANGE_REQUIRED`; unhired PM -> 403 `NOT_HIRED`
7. zod parse of params/query/body (use `z.strictObject`)
8. Handler gets `ctx = { req, ip, body, query, params, user: Principal }`; returns data, a `Response`, or throws `HttpError` (`lib/http/errors.ts`)

New route checklist: add to `src/lib/openapi/registry.ts` (Swagger at `/api/docs`, JSON at `/api/openapi.json`), add e2e tests (allowed role, forbidden role, unhired PM/SP). Scope documents by the principal **inside the query** (`$and`, never spread user filters over scope).

### Auth internals (`src/lib/auth/`)
* `service.ts`: register, login (lockout via `failedLogins`/`lockedUntil`), refresh (rotation; reuse detection ends the session), logout, logoutAll, changePassword. `tokens.ts`: access JWT (15 min, claims `sub`+`sid`), refresh token = random, stored hashed (sha256). `cookies.ts`: `access_token` (Lax, path `/`) and `refresh_token` (Strict, path `/api/auth`). `password.ts`, `audit.ts` (JSON `"level":"audit"` log lines), `respond.ts`, `schemas.ts`.
* `roles.ts` is the single source for who can self-register (`COMPANY`, `PROJECT_MANAGER`, `SALES_PROMOTER`), who an Admin can create (`ADMIN`, `HYPERMARKET`, `HR_MANAGER`), and "hired" semantics (`HIRE_ROLES = [PROJECT_MANAGER]`: PMs start as applicants until HR sets `hiredAt`; promoters are hired from sign-up but must complete their profile).
* Pages use `lib/auth/server.ts`: `requireUser`, `requireRole`, `getCurrentUser` (call inside Suspense; never cache). Client side: `lib/client/api.ts` (`api`, `sessionFetch`: refresh once on 401, de-duplicated).
* No `middleware`/`proxy` file: protection is in route wrappers and page-level `require*`.

### Account-less (token) links, `lib/logistics/tokens.ts`
Delivery driver and reception pages need no login: link token = `<id>.<HMAC(kind,id,version)>` using the server secret. Tours carry `linkVersion`; regenerating a link invalidates the old one. These routes are `access: 'public'` with tight rate limits. The public CV share (`/api/cv/[token]`) is a separate hashed-token mechanism on `ProfessionalProfile.shareToken`.

### Data-scope rules to know
* COMPANY data (campaigns, assets, orders...): `companyId = principal.id` in every query.
* PM data: `projectManagerId = principal.id` (`teams/service.ts scopeFor`).
* A foreign id answers like a missing one (404), not 403.

---

## 5. Domain logic (`src/lib`) by area

### Infrastructure
`db.ts` (cached mongoose connection) · `env.ts` · `http/{route,errors,client,rate-limit}.ts` · `openapi/{build,registry}.ts` · `utils.ts` (cn) · `brand.ts` (name, theme colours; feeds manifest and `npm run icons`) · `nav.ts` (per-role navigation + `homeRoute`; sidebar keys map to `App.nav.*` messages) · `sample.ts` (labelled "exemple" demo data) · `events/bus.ts` (in-process pub/sub: `job.published`, `application.received`, `agent.hired`, `contract.signed`, `rating.submitted`, `tier.upgraded`, `reputation.updated`; swappable for Redis later) · `constants/tunisia-regions.ts` · `client/{api,idb,field-errors}.ts`.

### Users, profiles, recruitment (Module 3)
* `users/service.ts`: createUser, adminCreate, listUsers (the data-scope rule: Admin sees all, HR sees staff roles), me, hire (HR), deactivate.
* `profiles/service.ts`: `ProfessionalProfile` CRUD, completeness gate for promoters, listing for HR, share link (`/api/cv/[token]`), legacy-user migration helpers (`User.phone/bio/skills` are deprecated, profile is the source of truth). `profiles/scope.ts`.
* `skills/service.ts`: skill catalog (`Skill`, normalized names). `scripts/seed-skills.ts`.
* `cv/extract.ts` (rules-based CV text -> name/phone/city/bio/skills) and `cv/pdf-text.ts` (PDF -> text via unpdf); `/api/profiles/extract-cv`.
* `offers/service.ts`: `JobOffer` lifecycle (draft -> published -> closed), `listOpenOffers` (filters, geo `near`), `suggestCandidates`. `offers/dates.ts`.
* `applications/service.ts`: apply (computes match score), withdraw, shortlist, accept (increments `filledCount`, may hire / emit events), reject; list own / per offer. Status enum APPLIED, SHORTLISTED, ACCEPTED, REJECTED, WITHDRAWN.
* `matching/index.ts`: `hardFilters` (eligibility) + `score` with `SCORING_WEIGHTS`, `MAX_PROXIMITY_KM=25`, versioned by `MATCHING_RULES_VERSION`; breakdown stored on the Application.
* `career/`: `levels.ts` (career tiers, debutant/confirme/senior style keys), `compute.ts` (`computeLevel`), `reliability.ts`, `evaluations.ts` (stats recomputed from all `Evaluation` rows, `levelAfterEvaluation`).
* `notifications/service.ts`: application notifications for PM/SP (`/api/notifications`).

### Spaces and bookings (Module 1)
* `spaces/service.ts` (662 lines, the big one): `getOrCreateStoreForUser` (one `Store` per HYPERMARKET owner), zones, spaces (`PromotionSpace`), offers (`SpaceOffer`), `listMarketplaceOffers`, `isSpaceAvailable`, `createBookingRequest`, `respondToBooking`, `counterBooking`, `getBookingCalendar`, `getStorePublicPlan`.
* `spaces/booking-machine.ts`: pure state machine. Statuses `PENDING, ACCEPTED, REFUSED, COUNTER_OFFER, CANCELLED`; whose turn it is, allowed actions, `MAX_COUNTER_OFFERS = 6`, `transitionBooking`. Double-booking prevented by `SpaceDayLock` (one doc per space per UTC day; `scripts/spaces/backfill-day-locks.ts`).
* `spaces/{floor-plan,sketch-to-plan,ai-plan,stand-geometry,constants,schemas}.ts`: legacy `Store.floorPlan` (zod item union), template estimation from a sketch, stand fit/clearance maths, activity enum (`DEGUSTATION, VENTE_DIRECTE, ANIMATION, LANCEMENT_PRODUIT, STREET_MARKETING`).
* `layouts/` (digital twin, see `docs/DIGITAL_TWIN.md`): `schema.ts` (`StoreLayout` zod, metres, X right / Z down / Y up, max 1000 objects), `service.ts` (readLayout, saveLayout with **revision compare-and-swap**, publishLayout, `readPublishedLayout`), `geometry.ts` (walls/openings/overlap warnings, `publicLayout` strips private data, undo/redo), `blueprint.ts` (inert SVG parse, PDF.js render), `offline.ts` (IndexedDB plan snapshots). Owner edits a **draft**; companies only ever see the **published** snapshot.

### Campaigns (Module 2)
* `campaigns/service.ts`: CRUD scoped by `companyId`; status is **derived** (`status.ts`: draft/planned/active/finished/archived from `launchedAt`, dates, `archivedAt`), plus `statusFilter` for queries.
* `types.ts` (shared with client: campaign types, expense categories `espaces|promoteurs|materiel|logistique|autre`, budget alerts at 80%, money helpers in millimes `sumTnd/timesTnd`, `estimatePrice`), `schemas.ts`, `expenses.ts` (budget view, receipts to GridFS), `receipt-store.ts` (GridFS buckets, magic-byte sniffing), `forecast.ts`, `insight.ts` + `insight-schema.ts` (Groq explanation of computed numbers only), `ideas.ts` + `ideas-schema.ts` (AI campaign ideas filtered to known catalogue items), `charts.ts`, `format`.
* Stands/booking bridge: `spaces.ts` (campaign-side `CampaignSpace`: `standsForCampaign`, `requestSpace`, `cancelSpace`, `syncSpaces` on read, `createCampaignWithStands`), `marketplace.ts` (**the** binding to Module 1 via `real-marketplace.ts` adapter), `providers.ts` (bindings for promoter rates and logistics catalogue: still sample data, `*_IS_SAMPLE = true`), `emna-integrations.ts` (interfaces other modules implement; "ask Emna before editing").
* Contracts and money: `contracts.ts` (contract per accepted space: open, prepare PDF, sign, verify), `contract-pdf.ts` (pdf-lib), `agreement.ts` (EIP-712 typed data, ABI, `judgeAgreement`; test checks ABI vs deployed artifact), `chain.ts` (server-side viem: owner key registers agreements and relays signatures; needs `BOOKING_CONTRACT_ADDRESS`, `SEPOLIA_RPC_URL`, `CONTRACT_OWNER_PRIVATE_KEY`), `invoices.ts` (invoice auto-issued once a contract is fully signed: `FAC-YYYY-NNNN`, payments, finance summary).
* Offline: `offline.ts` (`offlineSnapshot` for the phone) with client queue in `components/campaigns/offline-store.ts` (queued expenses).

### Team leader (Module 4)
* `teams/service.ts`: `listMyTeam`, `listAvailablePromoters` (free ranges), `assign`, `replace`, `endAssignment`, `updateAssignment`, `setSpot`, `evaluateAssignment` (writes `Evaluation`, recomputes promoter stats/level, emits events). Assignments are whole days (`teams/days.ts`: "YYYY-MM-DD" <-> UTC midnight, overlap and `freeRanges`).
* `teams/inspections.ts`: store round checklist (`StoreInspection`: stand/stock/signage/promoter ok|issue).
* Pure helpers shared with the map: `map.ts` (styles, keys), `cover.ts` (find cover for a gap), `visits.ts` (visit order), `outline.ts` (OSM building footprints).
* `stores/service.ts`: shared **catalog** of real stores a PM adds from the map (`CatalogStore`), stands per store (6 templates: counter, island, totem, endcap, popup, telecom), optional 3D scan (blob in production, `.data/scans` locally), scan settings/spots.

### Logistics (Module 5, see `docs/logistics/README.md`)
* `logistics/assets.ts`: places (depot|site), assets with 6-char QR codes (`codes.ts`, no 0/O/1/I), batch moves with idempotent `batchId` + undo, condition, retire; every change appends an `AssetEvent` (immutable history, optional GPS).
* `orders.ts`: equipment orders (lines per category x quantity, site, depot, period), picking by scan (`pickAssets`, idempotent `pickBatches`). `tours.ts`: delivery runs (stops, driver link, live position, ETAs). `reception.ts`: on-site reception by token (photos, scan check, missing/extra/damaged -> incidents; optional Gemini delivery-note reading, matched in `note-match.ts`).
* Pure/maps: `route-plan.ts` (haversine, nearest-order planning, ETAs), `road.ts` (OSRM, falls back to straight line), `geocode.ts` (Nominatim, policy-compliant). `delivery-schemas.ts`, `schemas.ts` (shared with client).
* Costs are meant to flow to `CampaignExpense` later (`costCents` fields exist).

### Engagement client (Module 6, `lib/engagement`)
* `survey-schema.ts` (shared with the client: question zod, `surveyIssues`, `validateAnswers`, `visibleQuestionIds`), `constants.ts`, `schemas.ts` (API bodies), `code-format.ts` (coupon code format, client safe), `tokens.ts` (HMAC participation link `<sessionId>.<sig(linkVersion)>`, coupon code derived from the coupon id, keyed lookup; key `ENGAGEMENT_LINK_SECRET` or `JWT_SECRET`).
* Services: `surveys.ts` (versions: draft editable, published immutable, `reviseSurvey`), `incentives.ts` (rules; coupons freeze terms), `sessions.ts` (state machine, briefing vs owner views), `access.ts` (explicit per-session grants by e-mail), `participation.ts` (public view, `submitResponse`, `settleCoupon`: unique `(incentiveId, serial)` + unique `responseId`, crash recovery `recoverPending`), `redemption.ts` (preview then one conditional update), `analytics.ts` + `anomalies.ts` + `exports.ts`, `scope.ts` (THE scope rules: brand = `companyId`, everyone else = active grant, hypermarket re-checked against `stand.hypermarketId`), `adapters.ts` (the only read of Campaign/CampaignSpace), `experiments.ts` (A/B: variant B stored on the session, `assign` by `tokens.variantIndex`, results), `assisted.ts` + `capture-store.ts` (offline-assisted capture: server upload rules / pure device queue; IndexedDB wrapper in `components/engagement/capture-storage.ts`).
* `ai/`: `analyst.ts` (bounded `generateText` tool loop, cache, concurrency, failure codes), `tools.ts` (scoped tools + `submit_report`), `proposals.ts` (approve = create a DRAFT only, revalidated), `redact.ts`.
* Routes: `/api/engagement/**` (33 files, listed in `lib/engagement/registry.ts`, spread into the OpenAPI registry). Pages: `(app)/app/engagement/**` (own sub-nav in `layout.tsx`), public `participer/[token]` and `coupon/[code]`.

---

## 6. Data model (`src/models`, 36 files)

| Model (collection) | Key fields / notes |
|---|---|
| `User` | email (unique, lowercase), role, `isActive`, `mustChangePassword`, `hiredAt/hiredBy`, lockout; `toPublicUser` is the only outward shape |
| `Session` | refresh-token hash, `expiresAt` (TTL), rotation/reuse detection |
| `RateLimit` | key, count, TTL |
| `ProfessionalProfile` | userId, bio, city, GeoJSON location, skills[ObjectId], experiences, availability, `careerLevel`, `stats`, `shareToken(hash)`, `shareEnabled` |
| `Skill` | normalized name, category |
| `JobOffer` | ownerId, `targetRole`, headcount, city/location, dates, schedule, pay (`payCents`, `payUnit`), `requiredSkills`, `minLevel`, `status`, `filledCount`, optional `campaignId` |
| `Application` | offerId, applicantId, status, `score`, `scoreBreakdown`, `rulesVersion`, decidedAt/By |
| `Notification` | per-user application notifications |
| `TeamAssignment` | projectManagerId, promoterId, startsAt/endsAt (UTC-midnight days), storeName, `location`, `footprint`, `place`, `floorSpot`, endedAt/cancelledAt |
| `Evaluation` | assignmentId, rating 1-5, attended, onTime, incidents, hours |
| `CatalogStore` (exports `Store`/`StoreDoc` from that file!) | PM-added real store: location, `stands[]` (StandConfig), `scan` (+ transform, spots) |
| `StoreInspection` | PM round: per-stand checks, location |
| `Store` | **different** model: a hypermarket owner's own store (Module 1): address, location, `floorPlan` (legacy mixed doc) |
| `StoreLayout` | per store: `revision`, `draft`, `published` (zod `StoreLayout` snapshots) |
| `SpaceZone`, `PromotionSpace`, `SpaceOffer` | zones; bookable stand (surface, capacity, activities, equipment, `floorSpot`, dimensions); rental offer (price, period) |
| `Booking` | spaceId, storeId, companyId, optional campaignId, dates, `proposedDailyRate`, `totalPrice`, status, `negotiation[]`, `customization` |
| `SpaceDayLock` | unique (space, day) lock for conflict-free booking |
| `Campaign` | companyId, name, client, type, objective, `needs`, `budget`, `allocations`, startsAt/endsAt, `launchedAt`, `archivedAt` |
| `CampaignSpace` | stand booked for a campaign (snapshot of stand/store info + booking link) |
| `CampaignContract` | contract per space: PDF in GridFS, hash, on-chain agreement id, signatures, tx hashes |
| `CampaignInvoice` | numbered invoice with embedded `payments[]` and `terms` snapshot |
| `CampaignExpense` | category, amount, optional receipt (GridFS) |
| `LogisticsPlace`, `Asset`, `AssetEvent` | depot/site; piece with code/category/condition/status/place/value; immutable history |
| `LogisticsOrder`, `LogisticsTour`, `LogisticsPhoto` | order (lines, picked, reception, incidents); run (stops, `linkVersion`, live position); photo bytes in Mongo |
| **M6** `EngagementSurvey` | one doc per VERSION (`seriesId`, `version`), `questions[]`, draft/published/archived |
| **M6** `EngagementIncentive`, `EngagementCoupon` | offer rules (TND, quantity, validity) / one entitlement with frozen `terms`, `serial`, keyed `lookup`, redemption fields |
| **M6** `EngagementSession`, `EngagementAccess` | session at a booked `CampaignSpace` (pinned survey version, `linkVersion`, `isDemo`) / explicit grants (`operate`, `redeem`) |
| **M6** `EngagementResponse`, `EngagementAiRun`, `EngagementProposal` | append-only answers / analyst runs / suggestions awaiting approval |

Mongoose models use either `models.X ?? model(...)` or plain `model(...)`. Only `User`, `Session`, `Skill`, `JobOffer`, `StoreLayout`, `Application`, `ProfessionalProfile` guard against recompile; follow the neighbouring file.

---

## 7. Frontend

### Routes (`src/app`)
* Public: `/` landing (`components/landing/*`), `/(auth)/{connexion,inscription,changer-mot-de-passe}`, `/profil` (applicant PM/SP status page), `/design` (component sheet, dev only), `/livraison/[token]` (driver), `/reception/[token]` (on-site delivery check), `/offline`, `/offline/{plans,logistique,campagnes}`.
* App shell: `/(app)/app/layout.tsx` guards (`requireUser`; temp password -> `/changer-mot-de-passe`; unhired PM -> `/profil`; promoter with incomplete profile -> `/profil`), builds nav from `navFor[role]`, picks locale (`localeFor`: PM gets `en`), wraps in `PlanAccount` + `AppShell`. `export const instant = false` + Suspense on per-user pages.
* Role -> pages (`lib/nav.ts`):
  * ADMIN: `utilisateurs`, `reservations`
  * HR_MANAGER: `candidatures`, `personnel` (no page yet: falls through to `[section]` "coming soon")
  * HYPERMARKET: `/app` dashboard, `espaces` (+ `espaces/atelier` 3D editor), `reservations`, `paiements`
  * COMPANY: `/app` brand dashboard, `explorer` (3D store explorer), `campagnes` (+ `nouvelle`, `[id]`, `[id]/modifier`, `[id]/stands`, `[id]/stands/[standId]`), `logistique/**`, `reservations`, `contrats`, `paiements`
  * PROJECT_MANAGER (English): `teams`, `map`, `offres` (+ `[id]`), `missions`, `rapports`
  * SALES_PROMOTER: `missions/disponibles`, `mes-candidatures`, `missions` (GPS check-in), `rapports`, `profil`
  * **M6**: `engagement` (+ `enquetes`, `offres`, `seances`, `analyse`, `valider`) for COMPANY; `engagement` (own granted sessions) and `valider` for SALES_PROMOTER, PROJECT_MANAGER (English) and HYPERMARKET. Public: `/participer/[token]`, `/coupon/[code]`
* Logistics pages: `logistique` (home), `lieux`, `lieux/[id]`, `commandes` (+ `[id]`, `[id]/preparer`), `tournees` (+ `[id]`), `scan`, `etiquettes`, `m/[code]` (asset passport).
* `src/app/api/**`: 130-ish route files (full table by feature in section 8).

### Components (`src/components`)
`ui/` shadcn-style primitives (badge, button, card, field, input, label, toast) · `app/` shell, dashboards, page header/skeleton, user list/forms, mission cards/check-in · `auth/` · `brand/` · `landing/` · `theme/` · `pwa/` (offline banner, SW registration) · `campaigns/` (cards, forms, charts, offline store/sync, contract & invoice cards, AI panels) · `spaces/` (+ `three/` 3D studio/canvas/scene) · `layouts/` (editor, 2D plan, meshes, explorer, offline plans) · `recruitment/` · `profile/` · `teams/` (member cards, dialogs; `map/` is the big subsystem: MapLibre store map, deck.gl, 3D `walk/` store scene with shoppers/promoter/stands, scan viewer, stand editor, visit plan, pure helpers with `.test.ts` beside them) · `logistics/` (`views/*` are the screens, `map/*` MapLibre layers, offline store/sync, QR camera/scanner, road instructions).

### Design system (see `docs/design/`, rules in AGENTS.md)
Direction A "Pétrole et corail". Tokens are generated: edit `scripts/design/palettes.mjs`, run `npm run tokens`, never hand-edit `src/styles/tokens.css`; colours only via semantic classes (`bg-primary`, `text-muted-foreground`, `bg-pop` max one per view). 44px touch targets, visible focus, logical CSS utilities (`ms-/me-`), all strings in `messages/*.json` (sentence case, no em/en dashes in French copy; `test/copy.test.ts` enforces).

### i18n
`next-intl`, no URL prefix. `src/i18n/request.ts` resolves `fr` (default) or `en`; `src/i18n/locale.ts` maps role -> locale. Server pages for PM pass `{ locale: "en" }` explicitly; client components rely on the `NextIntlClientProvider` in the app layout. `src/i18n/messages.test.ts` checks catalogues.

### PWA and offline
* `public/sw.js` (version const `VERSION`, bump to invalidate): precaches offline pages, never caches `/api/*`, caches selected read-only agent pages (cleared at logout via message `clear-user-data`), caches map tiles from OpenFreeMap (cap 4000), serves per-token pages for driver/reception.
* Offline data lives in the browser: IndexedDB (`lib/client/idb.ts`, `lib/layouts/offline.ts`), localStorage snapshots for campaigns, `components/logistics/offline-store.ts` (queue of scans/receptions with idempotent batch ids, synced by `offline-sync.tsx`), `lib/offline/cache.ts` (job offers/profiles). Everything private is wiped at logout.
* `manifest.ts`: `start_url=/app?source=pwa`, standalone, icons from `public/icons` (generated by `npm run icons`).

---

## 8. API surface (all under `/api`, all via `route()`)

| Feature | Endpoints | Roles |
|---|---|---|
| Auth | `auth/{register,login,refresh,logout,logout-all,change-password}`, `health` | public / any |
| Users | `users` (GET admin+HR, POST admin), `users/me`, `users/me/profile`, `users/[id]/hire` (HR), `users/[id]/deactivate` (admin,HR) | mixed |
| Profiles | `profiles` (HR,Admin), `profiles/[id]`, `profiles/me`(+`/share`), `profiles/extract-cv`, `cv/[token]` (public), `skills` | PM, SP, HR |
| Offers/applications | `offers`, `offers/[id]`(+`publish`,`close`,`suggestions`,`applications`,`applications/list`), `offers/open`, `applications/me`, `applications/[id]`(+`shortlist`,`accept`,`reject`,`status`), `notifications` | PM, HR, SP |
| Teams (PM) | `teams/me`, `teams/available-promoters`, `teams/assignments`(+`[id]`,`end`,`replace`,`spot`,`evaluation`), `teams/inspections` | PM |
| Catalog stores (PM) | `stores` (GET public, POST PM), `stores/catalog`, `stores/search`, `stores/[id]`, `stores/[id]/stands(...)`, `stores/[id]/scan(...)` (+`file/[name]`, `settings`, `token`) | PM |
| Hypermarket store | `stores/mine`, `stores/mine/floor-plan`, `stores/mine/layout` (GET/PUT/POST publish), `spaces`, `spaces/[id]`, `spaces/zones` | HYPERMARKET (+ADMIN read) |
| Marketplace/bookings | `marketplace/offers` (GET any, POST hypermarket), `marketplace/stores/[id]/{plan,layout}`, `bookings` (POST company), `bookings/calendar`, `bookings/[id]/respond` (hypermarket), `bookings/[id]/counter` (company) | HYPERMARKET, COMPANY |
| Campaigns | `campaigns`, `campaigns/[id]`(+`launch`,`archive`,`budget`,`expenses(...)`,`forecast/insight`,`spaces(...)`,`stands(...)`,`contracts(...)`: `pdf`,`sign`,`verify`; `invoices(...)`: `payments`), `campaigns/ideas` | COMPANY |
| Logistics (company) | `logistics/{places,assets,assets/moves,orders,tours,snapshot,geocode,photos}` and sub-routes | COMPANY |
| Logistics (token, public) | `logistics/driver/[token]/{,start,position,path,stops/[orderId]/arrive}`, `logistics/reception/[token]/{,photos,delivery-note,confirm}` | public + rate limited |
| **M6** Engagement | `engagement/{surveys,incentives,sessions,redemptions,analytics,ai,lookups}/**` (brand + granted staff), `engagement/public/participation/[token](/responses)` and `engagement/public/coupons/[code]` (public, rate limited) | COMPANY; staff only via grants |
| Docs | `docs`, `openapi.json` | outside production by default |

---

## 9. Cross-module seams (where modules meet; read before integrating)

* Campaigns <-> Spaces: `campaigns/marketplace.ts` + `real-marketplace.ts` call Module 1 services; booking changes reach campaigns by **sync on read** (`syncSpaces`). `Booking.campaignId` is optional.
* Campaigns <-> Recruitment/Logistics: `campaigns/providers.ts` still returns **sample** promoter rates (`PROMOTER_RATES_IS_SAMPLE`) and logistics catalogue (`LOGISTICS_IS_SAMPLE`); real modules exist but are not wired yet. `emna-integrations.ts` declares the interfaces (owner asked to be consulted).
* Two parallel store concepts: `Store` (hypermarket, Module 1, `/api/stores/mine`, layouts) vs `CatalogStore` (PM map catalog, Module 4, `/api/stores`). Not linked yet. `marketplace.ts` flags `HYPERMARKET_WALLETS_ARE_SAMPLE = true` (a test wallet signs for hypermarkets).
* Logistics: references `refs.bookingId/storeId/standId/campaignId` are empty placeholders; equipment costs are meant to become `CampaignExpense`.
* **M6** reads only `Campaign` and the accepted `CampaignSpace` (via `engagement/adapters.ts`, plus `syncSpaces`). It deliberately ignores `Store`/`CatalogStore` and `TeamAssignment`. Nothing in other modules calls Module 6.
* Recruitment <-> Teams: accepting an application / hiring emits events on `events/bus.ts`; evaluations feed career level and reliability.

---

## 10. Commands (full list: docs/COMMANDS.md)

```bash
cp .env.example .env            # set JWT_SECRET (>=32 chars), SEED_ADMIN_*
docker compose up -d mongo      # Mongo on localhost:27018
npm install                     # npm 11 required
npm run seed                    # first ADMIN; also seed:skills, seed:team, seed:logistics, seed:hypermarket, seed:engagement (Délice demo, synthetic)
npm run dev                     # PORT from .env (3000); dev:phone = 3001 for phone testing
npm test                        # unit, no DB (includes route-guard and copy/design checks)
npm run test:e2e                # needs Mongo, DB name must end in _test; DELETES users/sessions there
npm run test:browser | test:offline   # Playwright, port 3100, isolated DB
npm run lint && npm run typecheck     # finish line: lint + typecheck + test + test:e2e
npm run tokens | check:contrast | icons
docker compose up -d --build    # prod-like; COOKIE_SECURE=false to use over http://localhost
```

Env highlights (all optional unless noted): `JWT_SECRET` and `MONGODB_URI` required; `GROQ_API_KEY` (+ `ENGAGEMENT_AI_MODEL`, `ENGAGEMENT_LINK_SECRET` for M6), `GEMINI_API_KEY`, `BOOKING_CONTRACT_ADDRESS`+`SEPOLIA_RPC_URL`+`CONTRACT_OWNER_PRIVATE_KEY`, `BLOB_READ_WRITE_TOKEN`, `GOOGLE_MAPS_API_KEY`/`CESIUM_ION_TOKEN`, `OSRM_URL`, `TRUST_PROXY`, `APP_ORIGIN`, `DEV_ALLOWED_ORIGINS`, `ENABLE_SWAGGER`.

## 11. Tests (`test/` and colocated `*.test.ts`)

* Unit (no DB): `routes.test.ts` (every route guarded + in registry), `role-boundaries.test.ts`, `copy.test.ts`, `design.test.ts` (WCAG/token sync), `pwa.test.ts`, `booking-machine.test.ts`, `floor-plan`/`layouts`/`sketch-to-plan`/`spaces`/`store-models` tests, plus colocated tests for pure libs (matching, career, cv, campaigns agreement/invoices/pdf/forecast/charts, teams days/cover/map/visits/outline, logistics codes/route/road/note-match, offline stores, vendored assets).
* E2E (`*.e2e.test.ts`, real Mongo): auth, applications, offers, profiles, bookings, layouts, stores, teams, logistics, delivery, receipts.
* Browser (Playwright): `test/browser/{digital-twin,offline-plans}.spec.ts`. Helpers: `test/helpers.ts`.

## 12. Gotchas and conventions worth remembering

* Never return Mongoose docs or `passwordHash`; map through `toPublicUser`/view mappers. Never `use cache` anything user-specific.
* Dates for assignments, bookings and campaigns are **whole UTC days** ("YYYY-MM-DD" <-> UTC midnight); use `lib/teams/days.ts` helpers. Money in campaigns is TND floats summed in millimes (`sumTnd`); logistics costs are `*Cents`.
* Campaign status is derived, not stored. Contract and invoice documents snapshot stand/store info at creation.
* Offline-capable writes must be idempotent (`batchId`, `pickBatches`).
* **M6**: published surveys are immutable; coupon codes are derived (not stored), so rotating `ENGAGEMENT_LINK_SECRET`/`JWT_SECRET` kills every link and coupon; redemption is a coupon event, never a sale.
* Model file naming trap: `CatalogStore.ts` exports `Store`/`StoreDoc`, colliding by name with `Store.ts`.
* `Dockerfile` bundles `seed.mjs` for the container; `npm start` copies `public` and `.next/static` into `.next/standalone` first.
* `.mcp.json` configures shadcn, 21st.dev and Stitch MCP servers (design tooling only).
* Docs language is mixed: logistics and recruitment docs are French, auth/commands/team docs English.
