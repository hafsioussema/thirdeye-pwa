# Module 6: Engagement client (Consumer Engagement & Field Intelligence)

French label: **Engagement client**. Menu entry for brands, promoters, project managers (English screens) and hypermarkets; the module has its own sub-navigation under `/app/engagement`.

It manages customer participation **during** a promotion: a survey customers answer on their phone at a booked stand, a fixed-discount coupon, redemption at the till, metrics, and a tool-using AI analyst. It reads campaigns and booked stands (Module 2) but does not rebuild campaigns, bookings, recruitment, attendance, team assignments, equipment or finance.

## Screens

| URL | Who | What |
|---|---|---|
| `/app/engagement` | brand / granted staff | overview (brand) or "my sessions" (staff) |
| `/app/engagement/enquetes`, `/nouvelle`, `/[id]` | brand | survey list, builder, live preview, versions |
| `/app/engagement/offres`, `/nouvelle`, `/[id]` | brand | incentive offers |
| `/app/engagement/seances`, `/nouvelle`, `/[id]`, `/[id]/modifier`, `/[id]/reponses` | brand (all) / staff (granted only) | sessions, QR, counters, access, raw answers (brand only) |
| `/app/engagement/analyse` | brand | metrics, comparison, exports, AI analyst, suggestions |
| `/app/engagement/valider` | brand or user with a `redeem` grant | coupon validation (type or scan) |
| `/participer/[token]` | public | customer survey (no account) |
| `/coupon/[code]` | public | customer coupon page (read only) |

API: everything under `/api/engagement/**` (Swagger at `/api/docs`, tag list in `src/lib/engagement/registry.ts`).

## Domain model

Eight collections, all prefixed `Engagement`:

* **EngagementSurvey**: one document per *version*. `seriesId` groups versions. Draft is editable; **published is immutable** (409 `SURVEY_IMMUTABLE`); `revise` creates the next draft (idempotent, race-safe through the unique `(seriesId, version)`); archive is refused while an unfinished session pins the version. Questions: rating (1 to 5), single, multiple, text; stable `id`s; one condition `showIf` on an **earlier** question (so cycles are impossible); at most one `metric: "overall_rating"` question, which analytics treats as the satisfaction score.
* **EngagementIncentive**: the *rules* of an offer (fixed TND discount, up to 3 decimals, validity days, `maxQuantity`, optional `couponValidDays`). `draft → active ↔ suspended → archived`.
* **EngagementCoupon**: one individual entitlement. Terms are **frozen at issuance** (`terms`: title, product label, discount, instructions, `termsRevision`) so editing an offer never changes an issued coupon. Once coupons exist the offer's discount and coupon lifetime are locked; quantity cannot go below what was issued.
* **EngagementSession**: a customer activity at one stand during a period. Anchored on the campaign's **accepted** `CampaignSpace` (snapshot of stand/store kept). Pins one published survey version, optionally an offer, an assigned promoter, a target. `draft → scheduled → live ↔ paused → closed → archived`.
* **EngagementResponse**: append-only. No route edits or deletes it. Keeps the survey version answered, no contact data, no IP.
* **EngagementAccess**: explicit per-session grants (`operate`, `redeem`).
* **EngagementAiRun**, **EngagementProposal**: analyst runs (tool activity + report) and the suggestions waiting for a manager.

"Redemption" is an event on the coupon (`status: redeemed`, `redeemedAt`, `redeemedBy`, `redemptionKey`), not a separate collection.

### Lifecycle rules worth knowing

* **Closing a session stops answers; it never invalidates coupons.** Late redemptions are normal: a coupon is redeemable until its own `expiresAt` even after its session closed or was archived.
* **Offer suspended** = no new coupon *and* no redemption until reactivated. **Offer archived** = no new coupon, issued coupons stay redeemable until they expire.
* Opening/resuming needs the dates to allow it. A `live` session outside its dates accepts nothing (`accepting: false`).
* Editing: a draft session is fully editable; scheduled/live/paused only name and target; closed/archived nothing.

### Retention and deletion

Nothing referenced by history is cascade-deleted. Only *unused drafts* can be deleted: a draft survey (never published, so no session or response can point at it), a draft offer that was never activated and is unused, a draft session without responses. Published/archived surveys, issued coupons and responses stay for the life of the brand's account. There is no automatic purge in this version; a retention policy (for example anonymising free text after N months) is deferred.

## Security and scope

* Every protected query is scoped by the principal: a brand sees `companyId = principal.id`; the owner is never read from the request. Foreign ids answer **404**, like missing ones.
* Promoters, project managers and hypermarkets reach a session **only** through an active `EngagementAccess` grant. Role alone opens nothing (a hired PM with no grant sees an empty list). A hypermarket grant is `redeem` only and is re-checked against the stand's own venue (`stand.hypermarketId`) on every use: a hypermarket can never redeem another venue's coupons.
* A brand names people by **exact e-mail** when granting; no user directory is exposed. Unknown and ineligible accounts return the same 404.
* Staff get a **briefing** (stand, survey title, offer, counters). They never receive ratings, answer distributions, customer text, campaign budgets or exports.
* The seam with other modules is `src/lib/engagement/adapters.ts` only: read-only access to `Campaign` and `CampaignSpace` (and the existing `syncSpaces` so "accepted" is current). `Store`/`CatalogStore` and `TeamAssignment` are deliberately not used: they are not linked to bookings.

## Public participation

* The QR encodes `/participer/<sessionId>.<HMAC>`. The HMAC covers the session's `linkVersion` (`tokens.ts`, key `ENGAGEMENT_LINK_SECRET`, default `JWT_SECRET`). **Rotating the link** (`POST /sessions/[id]/link`) kills every printed QR. Forged, malformed, rotated, draft or archived sessions all answer one 404.
* The page shows only participation content: survey questions, the offer teaser (title, discount, product, validity, "available" boolean). No company, campaign, store, counters, targets or ids.
* Stops accepting when paused, closed, before start, after end, or revoked.
* Submissions are validated server-side against the **exact pinned version** (hidden questions refuse answers; text is plain, control characters stripped, length-capped). React escapes everything; CSV exports guard formula injection; PDF text is plain.
* **Retry protection is not participant uniqueness.** `submissionKey` (a UUID per page load) makes sending the *same* submission twice return the original response and coupon. It cannot stop one person answering again from a new page load, and the UI says so. Real limits: per-IP route limit (20/min), a per-session ceiling (300 per 10 min), and the offer quantity.
* If coupons run out the answers are still kept (`outcome: none_exhausted`) and the customer is told clearly.
* Payload limits come from strict zod schemas (key count, string lengths, option counts). The shared `route()` wrapper reads the body before validating, so a hard byte cap before parsing would need a change there (not done, to avoid touching shared code).

## Coupons

**Capacity without transactions.** The supported MongoDB is a single node (docker-compose `mongo:7`, no replica set), so multi-document transactions are unavailable. Instead:

* `EngagementCoupon` has `serial` (1…maxQuantity) with a **unique `(incentiveId, serial)`** index: the offer physically cannot issue more than its quantity, however many requests race. An issuer reads the top serial, tries `top + 1`, and on a duplicate-key error re-reads (bounded to 40 tries, each failure means someone else won).
* **Unique `responseId`**: one submission can never hold two coupons.
* The response is inserted first with `couponOutcome: "pending"`; the coupon is then created; the outcome is set with a conditional update. A crash in between leaves `pending`, and the customer's retry (same key) or `recoverPending()` finishes it once, idempotently. How many coupons were issued is always *the number of coupons*, never a counter that could drift.

**Credential.** Not stored. A 12-character Crockford code (60 bits, `XXXX-XXXX-XXXX`) is derived with an HMAC from the coupon id and a server secret; only a keyed lookup of it is indexed, so a database copy gives no usable code. Rotating `ENGAGEMENT_LINK_SECRET`/`JWT_SECRET` invalidates every link and coupon code: do not rotate it while coupons are live. Codes are never logged (audit lines carry ids only).

**Redemption** is preview then confirm: `POST /redemptions/preview` never writes (POST so the code stays out of URLs and logs; a `GET` can never consume a coupon). `POST /redemptions` is one conditional update `issued → redeemed` with `expiresAt >= now`; of N concurrent attempts exactly one succeeds. The same `idempotencyKey` by the same person returns the same success (`replay: true`); anyone else gets 409 `ALREADY_REDEEMED`. Allowed: the owning brand, or a user with a `redeem` grant on the coupon's session (a hypermarket only for its own venue); everyone else gets the same 404 as for an unknown code. A suspension that lands between the offer check and the update lets that one in-flight redemption complete.

**Pilot limits.** There is no checkout integration. What is recorded is a **coupon redemption**, not a verified sale: no revenue, basket, ROI or purchase is inferred anywhere, and the UI and exports say so.

## Analytics

Computed on the server from stored rows (`analytics.ts`), always with counts. A zero denominator is `null` ("not available"), never 0 %.

* Completed surveys: responses by `submittedAt`. Coupons issued: by `issuedAt`. Redemptions in period: by `redeemedAt`.
* **Redemption rate is a cohort rate**: of the coupons issued in the period, the share redeemed so far.
* Without `from`/`to`, figures are current totals.
* Answer distributions merge versions only where the question definition (type + option ids) is identical; ratings are comparable when every session used the same satisfaction question.
* Not inferred: foot traffic from submissions, samples handed out from scans, purchases from stated intent, sales or ROI from redemptions, promoter performance from customer outcomes.
* Exports (same scope as the screens): CSV summary, CSV responses (one row per answer), PDF summary with the definitions. Synthetic data is labelled in the UI and the PDF.
* Review flags (not accusations, not stored): ≥ 8 submissions in 60 s, one identical answer pattern in ≥ 40 % of ≥ 10 responses, ≥ 10 redemptions by one person in 5 min.

## AI analyst

`src/lib/engagement/ai/`. Groq through the Vercel AI SDK (`ai` 7, `@ai-sdk/groq` 4). Default model `openai/gpt-oss-120b` (Groq lists tool use and JSON schema support for it).

* Config: `GROQ_API_KEY` (shared with the rest of the app), optional `ENGAGEMENT_AI_MODEL` (default `GROQ_MODEL`, then `openai/gpt-oss-120b`). Read through `env()`; never sent to the browser.
* **Free key:** create an account at <https://console.groq.com>, open *API Keys*, create a key, put it in `.env` as `GROQ_API_KEY=...`, restart. Nothing here enables billing, paid tools or another provider. Free-plan limits are set by Groq and change; check the console's limits page. When the quota is hit the run is stored as failed with `AI_QUOTA` and the UI says to retry later.
* **Without a key** the panel explains how to enable it; `POST /ai/runs` answers 503 `AI_DISABLED`; surveys, offers, sessions, coupons, analytics and exports are unaffected. An AI failure never touches business records: runs only write `EngagementAiRun` and `EngagementProposal`.
* **Agent:** `generateText` with tools, `stopWhen: [isStepCount(6), hasToolCall('submit_report')]`, 1500 output tokens, 100 s timeout, 3 SDK retries (which honour the provider's retry-after), 20 runs/hour/brand, one live run at a time per brand (429 `AI_BUSY`).
* **Free-plan budget:** Groq's free plan allows **8000 tokens per minute** for `openai/gpt-oss-120b`, and every tool step resends the conversation. So the prompt, the tool schemas and the tool results are deliberately small (results ≤ 3000 chars), a 429 is waited out through the SDK's retry-after (hence the 100 s timeout), and the last allowed step is forced to `submit_report` so a run always ends structured. If the model still answers in prose, one short extra call turns that text into the report (it reads no new data). A provider 429 that outlasts the retries is stored as `AI_QUOTA`.
* **Tools** (each: strict zod input, ownership from the authenticated brand, sessions limited to the question's scope, compact bounded output ≤ 3000 chars, no free query/URL/shell/code): `get_session_metrics`, `compare_sessions`, `get_survey_definition`, `get_offer_terms`, `get_feedback_sample` (redacted, ≤ 20 comments of ≤ 240 chars, cut to the budget, marked `untrustedCustomerComments`), `save_recommendation_draft` (≤ 5 per run; the model gives a `sessionId` and a plain question `{type, prompt, options[]}`, the server resolves that session's survey or offer and builds the real question, so the model never handles ids), and the closing `submit_report`.
* **Privacy:** the model never receives customer contact data (none is collected), e-mails, phones, links or handles (redacted), credentials, brand/company names or ids beyond opaque session ids, or unrelated campaigns.
* **Cache:** key = brand + normalised question + scope + model + prompt version + a data revision (counts and latest timestamps of responses/coupons). Never shared across brands; failed runs are not cached. "Relancer" bypasses it.
* **Stored:** question, tool activity summaries and the final report. No chain of thought.
* **Cannot:** publish surveys, change active offers, redeem coupons, message anyone, change budgets, touch other modules.
* **Suggestions → drafts:** `POST /ai/proposals/[id]/approve` is a separate authenticated action. It re-reads the target (stale if the survey has a newer published version, or the offer is archived or gone), claims the decision once (double clicks make one draft) and only ever creates a **draft**: a new survey version with the question appended, or a *new* draft offer. The original is untouched.

## A/B experiments

One session, two variants. **A is always the session's own survey and offer; B is an explicit alternative** (another published survey version and/or another offer of the same campaign), stored on the session (`experiment`) and editable in draft only. B must differ from A and both surveys must carry the satisfaction rating question, otherwise they are not comparable (409 `EXPERIMENT_NO_DIFFERENCE` / `EXPERIMENT_NOT_COMPARABLE`).

* **Stable assignment:** `variantIndex(sessionId, assignmentKey)` is an HMAC of the session id and a random UUID the customer's browser keeps (`localStorage`, not an identifier of a person). Same key, same variant on every visit; about half of the keys land on each. The public page never mentions a test.
* Each response stores `variantKey` and the survey version of **its own** variant; each coupon stores `variantKey` and the terms of the offer its variant carried.
* **Results** (`GET /api/engagement/sessions/[id]/experiment`, shown on the session page): per variant, responses, coupons issued/redeemed, the cohort redemption rate with its counts, average rating with its count, then B minus A in percentage points and rating points, only when both sides have data. **No significance test is computed or claimed**; under 30 responses in a variant the screen says to read it as a hint.
* The promoter briefing does not state an offer when a test runs (the offer differs per customer).

## Offline-assisted capture

For a promoter who types a customer's answers on their own device at a stand with poor network (`/app/engagement/seances/[id]/saisie`, `operate` grant or the brand).

* The device stores the pinned survey version(s) (`GET …/capture`) and the entries in **IndexedDB** (`lib/client/idb.ts`, keys `engagement.capture.*`), scoped to the signed-in account; another account's data is dropped when seen. The pure queue logic is `lib/engagement/capture-store.ts`.
* Pending entries are shown with a counter and a connection pill; they upload on reconnect (`online` event), on page open and on "Envoyer maintenant", in batches of 50, oldest first.
* **Idempotent:** each entry has a device-made `entryId`, used as the response's `submissionKey`; a retried or lost-ack upload answers `duplicate`, never a second response.
* **Version preserved:** each entry carries the survey version that was on screen; the server accepts it only if it is a version the session pins (`VERSION_MISMATCH` otherwise) and validates the answers against it. With an A/B test the device picks a variant per entry and sends it.
* The server checks the capture time against the session dates (± 10 minutes) and that it is not in the future (`OUTSIDE_WINDOW`), and that the session is live, paused or closed (an entry typed during the session may be uploaded after it closed). Each entry gets its own verdict (`saved`, `duplicate`, `rejected` + reason); a rejected one stays on the device for the person to discard.
* **No coupon is ever promised, issued or redeemed offline.** Assisted entries are feedback only (`couponOutcome: none_assisted`, `source: assisted`). A coupon is handed to the customer themselves, online, through the QR; so nothing can expire or run out between the typing and the sync, and the screen says so.
* Privacy: entries hold no personal data. **Logout:** the capture screen wipes the device's entries when it sees the logout request, when another account opens it, or on "Effacer les saisies"; `clearEngagementCaptureData()` (components/engagement/capture-storage.ts) wipes everything, but the shared app-shell logout (another module's file) does not call it yet. Logging out from any other page therefore leaves the account-scoped entries on the device until the same device opens the capture screen again.
* **Reloading or navigating while offline works** (production build only, where the service worker runs): `public/sw.js` precaches `/offline/engagement` (a page with no data) and redirects any `/app/engagement/...` navigation to it with `?from=` set to the page it replaces. That page lists the sessions this phone holds a capture for, or opens the one named in `?from=` / `?s=`, from IndexedDB (entries, survey definition, and the question pictures saved as data URLs). Condition: the capture was opened once online, so the survey is on the phone. The offline page cannot know who is signed in, so it opens what the device kept (anonymous entries) and the upload needs the right account's cookie.
* **Service worker fix (shared file):** `public/sw.js` called a `precacheLogistics` function that did not exist (a merge leftover). The ReferenceError made the whole `install` fail, so the worker never activated and **no offline mode worked anywhere in the app**. It now uses the existing `precachePage` for every offline page (optional ones cannot fail the install) and `VERSION` is `v20`. `test/engagement-sw.test.ts` runs the real file in a simulated worker and would have caught it. Worth telling the owner of that file.

## Question images

A question can carry one picture (a product, a shelf, a packaging).
* **Upload** (`POST /api/engagement/images`, brand only): JPEG, PNG or WebP recognised from the **bytes** (not the declared type or the name), at most 400 KB, max 200 per brand. The builder shrinks the picture in the browser (1200 px, JPEG) before sending. SVG, GIF, HTML and anything else are refused, so nothing executable can be stored.
* **Storage:** `EngagementImage.data`, a base64 string in MongoDB (without a data-URL prefix), immutable, with a random 128-bit `key`. Existing binary `bytes` records remain readable; no migration is required. A question references `image: { key, alt }`; the **alt text is mandatory** (screen readers, failed loads). A question can only use its own brand's pictures (409 `IMAGE_NOT_FOUND` otherwise), checked on create, edit and publish. Published versions, new versions (`revise`) and duplicates keep the same picture.
* **Builder:** add, replace or remove a picture on any question. The picker works with keyboard and touch. Saving, publishing, reordering, deleting questions and switching to preview wait until uploads finish, so an image cannot be omitted or attached to the wrong question.
* **Serving:** `GET /api/engagement/public/images/[key]` is public (the customer's page has no login), unguessable, rate limited, and answers with `nosniff`, a sandboxing CSP, `immutable` caching and `same-origin` resource policy. Unknown or malformed keys are plain 404s.
* **Offline capture** saves the pictures as data URLs on the phone while online, so the form still shows them without a network.
* Not done: deleting unused pictures (they are kept; there is no purge yet), pictures on answer options, and image analytics.

## Seeds (demo data)

`npm run seed:engagement [-- brand@example.com]` creates the clearly labelled **Délice (démonstration)** scenario: two supermarkets (Tunis ≈ 70 % redemption, Ariana ≈ 30 %), a published survey, a 1 TND offer (200 coupons), two live sessions and ~100 invented answers/coupons, all flagged `isDemo`. It only adds records for that brand, stops if the demo already exists, refuses `NODE_ENV=production` and non-local databases (`--allow-remote` to override), and creates demo staff accounts with `SEED_ENGAGEMENT_PASSWORD` (or prints a random one).

## Tests

* Unit (no DB): `src/lib/engagement/*.test.ts`, `src/components/engagement/messages.test.ts` (every message key used by the screens exists in `fr.json`, and in `en.json` for the screens project managers open).
* E2E (real Mongo, `npm run test:e2e`): `test/engagement.e2e.test.ts` (roles, isolation, surveys, offers, sessions, grants, public flow, issuance concurrency and recovery, redemption concurrency, analytics, exports) `test/engagement-ai.e2e.test.ts` (mock model: tool use, scope, limits, failures, cache, approvals), `test/engagement-experiment.e2e.test.ts` (A/B setup, stable assignment, per-variant coupons and results) and `test/engagement-assisted.e2e.test.ts` + `test/engagement-capture.e2e.test.ts` (assisted upload rules, and the device queue logic driven against the real route). No paid AI call is ever made.
* No automated browser test for this module (dropped on request). The screens were checked by hand against the dev server; the whole workflow is also covered through the route handlers in the e2e tests above.

## Completed / deferred

Completed: surveys (versioned), offers, sessions, access grants, public participation, coupons, redemption, analytics, CSV/PDF exports, review flags, AI analyst with approvals, seed, English operator screens, **A/B experiments**, **offline-assisted survey capture**.

Deferred, not implemented:
* Offline for the *customer's own* answers (a customer needs a connection to answer and to receive a coupon, by design).
* Retention/purge policy; push or e-mail notifications; a cashier role beyond explicit grants; checkout integration (so no sales metrics); a hard request-size cap before parsing; Arabic as an app interface language (survey *content* may be Arabic).
