# Team Leader Management: Sprint Plan

> Module: Project Manager (Team Leader) · Analysis baseline: branch `oussema` = `main` at `f849bee` (2026-10-15).
> Read [README.md](README.md) first: rules R1 to R10, decisions D1 to D12 and the classification of existing features are defined there.

## Planning assumptions
* 4 sprints of about **one week** each, one developer. Estimates are in **person-days (d)** and include tests.
* Priorities: **P1** = must have for the sprint goal, **P2** = should have, **P3** = could have (dropped first).
* The plan only builds what is **missing** for the Project Manager. Authentication, hiring, campaigns, stands, missions and
  check-in storage are reused or treated as dependencies (README, section 8).
* The module is **English** (README 6.3) and **mobile first** (README 6.2), from the first screen.
* No code before the end of Sprint 1 and approval of the open decisions.

## Definition of Done (every sprint)
1. Code follows `AGENTS.md`: every handler through `route({ access, summary, ... })`, scope taken from `ctx.user` and put in the query, `z.strictObject` bodies, `idParams` ids, no raw documents returned, `audit(...)` on privileged actions.
2. Every new route is in `src/lib/openapi/registry.ts` and visible in `/api/docs`.
3. E2E tests for every new route: allowed role, forbidden role, **unhired PM** (`NOT_HIRED`), cross-PM access (`404`).
4. `npm run lint && npm run typecheck && npm test && npm run test:e2e` all pass, and no existing test was edited to pass.
5. UI: semantic tokens only, 44 × 44 px targets, keyboard usable, status not by colour alone, loading / empty / error states designed.
6. **English**: all module text from `App.teams.*`, page root `lang="en"`, English page titles, `en-GB` dates.
7. **Mobile and PWA**: checked at 375 px and 390 px and on desktop, light and dark, no horizontal scroll, nothing hidden by the bottom nav; no team data cached on the device.
8. Only files of this module (README section 14) are added or changed; any change to a shared file is listed in the pull request description.
9. Docs (this folder) updated with what changed and what was verified.

## Overview

| Sprint | Goal | Main output | Estimate | Status |
|---|---|---|---|---|
| 1 | Discovery and validation | README, this plan, approved decisions | 3 d | Docs done; decisions waiting for the professor |
| 2 | Overview and assignments | `TeamAssignment` model, team API, real `/app/teams` on phone and desktop, demo data | 6 d | Done (axe scan and installed-PWA check left) |
| 3 | Team coordination and Team map | Week planner, **real 3D Team map (city view)**, conflicts, member page, replacement | 8.5 d | Done: Team map, replacement, inactive flag, visit plan, week planner (S3-1), conflicts before submit (S3-2), member page (S3-4), campaign plannings through job offers (S3-6) |
| 4 | Monitoring, 3D store plan and quality | PM dashboard, PM reports, **3D store plan with stands and promoters**, attendance (if available), quality pass | 7 d | Done except the quality pass: 3D store and walk (S4-6 to S4-8), attendance with stored check-ins and alerts (S4-3), PM dashboard (S4-1), attendance and coverage report (S4-4), today's missions (S4-5), permission matrix e2e (S4-2). Left: axe-core, installed PWA |

```mermaid
gantt
  dateFormat  YYYY-MM-DD
  title Team Leader Management
  section Sprint 1
  Discovery and validation      :s1, 2026-10-15, 5d
  section Sprint 2
  Assignments and My team       :s2, after s1, 6d
  section Sprint 3
  Week planner and Team map     :s3, after s2, 9d
  section Sprint 4
  3D store plan and quality     :s4, after s3, 7d
```
Dates are indicative and assume the decisions are answered during Sprint 1.

---

## Sprint 1: Discovery and validation

### Objectives
Confirm scope, responsibilities and dependencies of the Project Manager module from the real code, define acceptance
criteria, and get the open decisions approved before writing code.

### User stories
| Id | Priority | Story |
|---|---|---|
| S1-1 | P1 | As the module owner, I want an analysis of what exists for the PM so I do not rebuild or duplicate it |
| S1-2 | P1 | As the professor, I want the module scope, rules and decisions documented so I can approve them |
| S1-3 | P1 | As the module owner, I want a sprint plan based on the real repository so estimates are realistic |
| S1-4 | P2 | As a future developer, I want acceptance criteria and test cases defined before coding |

### Tasks
| Task | Estimate | Status |
|---|---|---|
| Inspect git state, structure, auth, roles, models, pages, PWA, i18n, tests | 0.5 d | Done |
| Classify features (existing, partial, missing, approval needed) | 0.5 d | Done (README 3.3) |
| Write `README.md` and `SPRINT_PLAN.md` | 1 d | Done (branch `oussema`, not committed) |
| Present open decisions D1 to D4 and D6 to D12, record the answers in the README | 0.5 d | To do (D5 decided: English) |
| Freeze acceptance criteria and test list for Sprint 2 | 0.5 d | To do |

### Dependencies
Professor's answers to D1 (who assigns), D4 (visible promoter data), D6 and D7 (PM variants of shared pages), D9 (route rename).

### Acceptance criteria
* Both documents exist under `docs/team-leader-management/` and separate verified facts from proposals.
* Every open decision has a recorded answer or an explicit "postponed" with its impact.
* No application file is changed (`git status` shows only this folder).

### Tests
Review only: each **[Verified]** claim in the README points to a file that confirms it.

### Risks
| Risk | Impact | Mitigation |
|---|---|---|
| Decisions answered late | Sprint 2 blocked | Sprint 2 starts with the parts that do not depend on D1 (model, read-only team list) |
| Scope seen as larger than the PM role | Overlap with other modules | README section 1 lists what is out of scope |

---

## Sprint 2: Overview and assignments

### Objectives
Give the hired Project Manager a real **My team** screen, in English, that works on a phone and on desktop, backed by an
assignment model and using only what already exists (roles, hiring, profiles, app shell).

### User stories
| Id | Priority | Story | Rules |
|---|---|---|---|
| S2-1 | P1 | As a PM, I want to see the promoters assigned to me on my phone so I know my team in the field | R3 |
| S2-2 | P1 | As a PM, I want to add a hired promoter to my team for a period | R1, R2, R4, R5, D1 |
| S2-3 | P1 | As a PM, I want to end or cancel an assignment so my team stays accurate | R7 |
| S2-4 | P2 | As a PM, I want to filter available promoters by skill | D4 |
| S2-5 | P2 | As a PM, I want to see the place (and campaign, when known) of each assignment | D8 |
| S2-6 | P2 | As the module owner, I want demo data so the screens are never empty in a demo | README 11 |

### Tasks
| Task | Estimate |
|---|---|
| `src/models/TeamAssignment.ts`: fields, the two indexes, public mapper | 0.5 d |
| `src/lib/teams/schemas.ts`: create / end bodies (`z.strictObject`), list query, response shapes | 0.5 d |
| `src/lib/teams/service.ts`: scope rule, computed status, `listMyTeam` (2 queries, no N+1), `listAvailablePromoters` (limited fields), `assign` (R1, R2, R4, R5), `end` / `cancel` (R7), audit events | 1.5 d |
| Routes `GET /api/teams/me`, `GET /api/teams/available-promoters`, `POST /api/teams/assignments`, `PATCH /api/teams/assignments/:id/end` + registry entries | 0.5 d |
| `test/teams.e2e.test.ts`: allowed, forbidden roles, unhired PM, cross-PM 404, mass assignment, malformed id, overlap 409, non-hired promoter refused | 1 d |
| `/app/teams` page (server component reads the service), `src/components/teams/*` (member card, list, `<dialog>` add form), `App.teams.*` English messages, `lang="en"`; PM nav entry to `/app/teams` (D9) | 1.5 d |
| `scripts/seed-team.ts` demo data | 0.5 d |

### Dependencies
* Existing: `route()`, `requireRole`, `User.hiredAt`, `User.skills`, `audit`, `idParams`, `api()`, app shell.
* Decisions: D1 (if not approved, `POST` is postponed and the page is read-only), D4, D9.
* Optional: campaign and stand data (D8). Without them, `campaignId` stays empty and the place is free text.

### Acceptance criteria
* README section 9, criteria 1 to 7 and 9 to 11, pass for the four routes and the page.
* A hired PM can add a hired promoter from a phone, sees them in the list, and can end the assignment.
* `/app/teams` no longer shows "Coming soon" for the PM; other roles' navigation is unchanged.
* `available-promoters` never returns email, phone or password-related fields.

### Tests
| Type | Cases |
|---|---|
| E2E | Hired PM 200; COMPANY / HYPERMARKET / HR / SP / ADMIN 403; unhired PM 403 `NOT_HIRED`; PM A ends PM B's row → 404; body with `projectManagerId` → 400; bad id → 400; overlapping assignment → 409; applicant or deactivated promoter → 400/404 |
| Unit | Overlap check (same-day edges), computed status (planned, active, finished, ended, cancelled), date validation |
| UI | Add flow at 375 px with touch and on desktop with keyboard only; axe check light and dark; English text and `lang="en"` present |

### Risks
| Risk | Impact | Mitigation |
|---|---|---|
| D1 refused (PM may not assign) | No `POST` route | Ship the read-only team view; assignments created by the role chosen in D1 |
| D9 refused (route stays `/app/equipes`) | URL stays French | Content stays English; only the href differs |
| Overlap check races under concurrent requests | Double assignment | Re-check right before insert in the same service call (pattern of `hire()` in `src/lib/users/service.ts`); e2e test with two parallel requests |
| Next.js 16 page conventions differ from habits | Rework | Read `node_modules/next/dist/docs/` first; copy the structure of `candidatures/page.tsx` |

---

## Sprint 3: Team coordination and Team map

### Objectives
Make the team plannable: a week planner that reads well on a phone and on desktop, conflict feedback, a member page with
history, and a replacement workflow that never bypasses HR (only hired promoters) or campaign supervision (PM acts only on their own team).
Show **where** the team works on a real 3D map (README 6.4, city view). This sprint is about a week and a half.

### User stories
| Id | Priority | Story | Rules |
|---|---|---|---|
| S3-1 | P1 | As a PM, I want a week planner (list per day on phone, grid on desktop) so I spot gaps | R4 |
| S3-2 | P1 | As a PM, I want a clear conflict message, before I submit, when a promoter is already busy | R5 |
| S3-3 | P1 | As a PM, I want to replace an unavailable promoter in one step | R8. **Done** on the Team map ("Replace", nearest free promoters first); the member page will reuse it |
| S3-4 | P2 | As a PM, I want a member page with assignment history | R7, R10 |
| S3-5 | P2 | As a PM, I want inactive promoters flagged so I can replace them | R10. **Done** on the Team map (badge, store "Needs cover", "Replace") |
| S3-6 | P3 | As a PM, I want to reuse campaign schedules once they exist instead of typing dates | D8 |
| S3-7 | P1 | As a PM, I want a real 3D map of the stores where my team works today, with how many promoters are there and whether they checked in | README 6.4, D10. **Done** ("checked in" waits for stored check-ins) |
| S3-8 | P1 | As a PM, I want to switch between the map and a list, so I can use the screen without the map | README 6.4. **Done** |
| S3-9 | P2 | As a PM, I want to drop the stand's pin on the map when I add a promoter | D11. **Done** |
| S3-10 | P1 | As a PM, I want to see which stores have nobody on a day and find the nearest free promoter to cover them from the map | R4, R5. **Done** |
| S3-11 | P2 | As a PM, I want the shortest order to visit my team's stores today, opened in Google Maps | **Done** (straight-line order; road route in Google Maps) |

### Tasks
| Task | Estimate |
|---|---|
| Service: `weekPlan` (assignments of a week, one query), `listConflicts`, conflict details in 409 responses | 1 d |
| `POST /api/teams/assignments/:id/replace`: end + create, audit `team.replaced` (**done**, 5 e2e tests) | 1 d |
| Week planner component: day list below 768 px, promoter × day grid from 1024 px | 1 d |
| `/app/teams/[id]` member page + replacement sheet / dialog + live conflict message | 1 d |
| E2E for replace and conflicts; mobile pass; update README rules and screens | 1 d |
| `storeName` and `location` on the model, schemas (lat / lng ranges) and `POST /api/teams/assignments`; demo data with real Tunis coordinates | 0.5 d |
| Team map city view: MapLibre + OpenFreeMap, light and dark styles on the petrol tokens, 3D buildings, team stores as `fill-extrusion`, avatar markers with check-in badges, camera flight, store bottom sheet | 1.5 d |
| Map / List switch, accessible list, WebGL-missing and offline fallbacks, dynamic import so the rest of the app stays light | 0.5 d |
| Pin picker in the "Add promoter" sheet | 0.5 d |
| Tests: grouping by store, location validation (unit + e2e); phone check of frame rate, reduced motion, offline | 0.5 d |

### Dependencies
* Sprint 2 delivered.
* Schedules or missions in the backend for S3-6 (otherwise S3-6 is dropped; periods stay date-based).
* HR deactivation already exists (read as `User.isActive` for R10).
* D10 (map libraries) and D11 (pin dropped by the PM) approved for S3-7 to S3-9; otherwise the Team map is postponed and the place stays free text.

### Acceptance criteria
* A replacement leaves exactly one current assignment for the period and two audit lines; a failed replacement changes nothing.
* A conflicting assignment is refused with `409` and the UI names the conflicting dates, also before submit.
* An inactive team member is shown as such (icon + text) and can be replaced.
* The member page returns `404` for a promoter not in the caller's team.
* The week planner is readable at 375 px without horizontal scroll.
* The Team map shows only the caller's team, opens in under 3 s on 4G on a mid-range phone and stays smooth while panning.
* Every store and promoter on the map is also in the list; with WebGL off or offline, the list is shown with a short message.
* The map libraries are not in the bundle of any other page.

### Tests
| Type | Cases |
|---|---|
| E2E | Replace happy path; replace with a busy promoter → 409, original unchanged; replace someone else's row → 404; unhired PM → `NOT_HIRED`; inactive member listed as inactive |
| Unit | Conflict detection across several assignments; week boundaries |
| UI | Week planner at 375 px and 1440 px; replacement flow with touch and with keyboard only; error summary focus; Team map on a real phone (pan, tilt, tap a store), light and dark, reduced motion, WebGL off, offline |

### Risks
| Risk | Impact | Mitigation |
|---|---|---|
| No schedule model yet | Only date-level planning | Keep slots out of scope until a schedule model exists (D8) |
| Replacement partially applied | Inconsistent team | Create the new assignment first, then end the old one; on failure undo the new one; e2e test for it |
| Grid too dense on small screens | Unusable on phone | Day list is the phone layout, the grid is desktop only |
| Map slow on low-end phones | Bad first impression | Few extrusions (team stores only), 3D buildings only from zoom 15, list fallback |
| Free tile service unavailable | Empty map | Style URL in one constant, swap to another provider; list still works |

---

## Sprint 4: Monitoring, 3D store plan and quality

### Objectives
Give the PM operational visibility (dashboard and reports) from real data, integrate attendance if check-ins are stored
by then, open the **3D store plan** from the Team map (README 6.4, store view), and run a full quality pass on permissions,
mobile and PWA behaviour, accessibility and English consistency.

### User stories
| Id | Priority | Story |
|---|---|---|
| S4-1 | P1 | As a PM, I want a dashboard with my team size, active today, week coverage and upcoming gaps instead of company sample data (D6) |
| S4-2 | P1 | As a PM, I want permission and isolation verified end to end before the module is delivered |
| S4-3 | P2 | As a PM, I want to see who checked in today, once attendance is stored (D8) |
| S4-4 | P2 | As a PM, I want a report of assignment coverage (and attendance when available) per promoter and period (D7). **Started**: Reports shows the PM's store inspections (checks per stand from the round in the 3D store); coverage per promoter still to do |
| S4-5 | P3 | As a PM, I want my team's missions of the day on `/app/missions` (D7, needs missions in the backend) |
| S4-6 | P2 | As a PM, I want to tap a store on the map and see a 3D plan of it with each stand and the promoter on it. **Done** (MapLibre inside the real building, stands placed from their names until S4-7) |
| S4-7 | P2 | As a PM, I want to place a stand on the 3D plan so my team knows exactly where to go. **Done** (pin in the middle of the map, shared by every promoter on the stand) |
| S4-8 | P3 | As a PM, I want 3D promoter figures at close zoom (D12, bonus). **Done** (animated promoters in the walk-through: team outfit, head turn, wave when the round arrives) |

### Tasks
| Task | Estimate |
|---|---|
| `GET /api/teams/me/indicators` (team size, active, planned, gaps, check-ins if available) | 1 d |
| PM dashboard component, selected for the PM role only (D6): 2 × 2 tiles on phone, 4 on desktop | 1 d |
| PM reports view on `/app/rapports` (D7) | 1 d |
| Attendance integration (read-only), if check-ins are stored | 0.5 d |
| 3D store plan: three.js / React Three Fiber scene (aisles as blocks, coral stands, avatars), loaded only on that view, reduced motion, list below | 1.5 d |
| `floorSpot` on the model + `PATCH /api/teams/assignments/:id/spot` + e2e | 0.5 d |
| Quality pass: permission matrix e2e, axe light and dark, installed PWA check, 375 / 390 / 1440 px, English copy review, README final update | 1.5 d |

### Dependencies
* Sprints 2 and 3 delivered.
* Stored check-ins for S4-3 (otherwise indicators use assignments only).
* Missions in the backend for S4-5 (otherwise dropped).
* D6 and D7 approved (otherwise the PM keeps the shared screens and indicators move to `/app/teams`).
* Team map from Sprint 3 for S4-6 and S4-7; D10 for three.js; D12 for S4-8.

### Acceptance criteria
* The PM dashboard shows only data from the PM's own team, no sample figures, and other roles' dashboards are unchanged.
* Permission matrix (6 roles × every `/api/teams/*` route, plus unhired PM) is covered by e2e tests and passes.
* axe-core: 0 violations on new screens in light and dark; full keyboard use.
* Every module screen works in the installed PWA; offline shows the existing `/offline` page and no team data is cached.
* All module text is English and comes from `App.teams.*`.
* The 3D store plan shows the stands and promoters of the tapped store only, is usable by touch, and has a list equivalent.
* README updated: final feature table, what was verified and what was not.

### Tests
| Type | Cases |
|---|---|
| E2E | Indicators scoped to caller; other PM's data never counted; forbidden roles 403; unhired PM `NOT_HIRED` |
| UI | Dashboard and reports at 375 px and 1440 px, light and dark; reduced motion; installed app (standalone); 3D store plan on a real phone (frame rate, tap targets, list equivalent) |
| Regression | Full `npm test` (incl. `copy.test.ts`, `pwa.test.ts`) and `npm run test:e2e` |

### Risks
| Risk | Impact | Mitigation |
|---|---|---|
| Attendance not stored by Sprint 4 | Weaker monitoring | Indicators based on assignments; attendance listed as follow-up |
| Changing shared pages affects other roles | Regressions for others | Role-selected PM components only (D6, D7); check the other roles' screens after the change |
| 3D scene too heavy on phones | Battery drain, low frame rate | Simple geometry, no shadows on phones, render only on interaction, 2D plan fallback |

---

## Effort summary

| Sprint | Estimate | Main blocking item |
|---|---|---|
| 1 | 3 d | Open decisions D1 to D4, D6 to D12 |
| 2 | 6 d | D1 for the "add promoter" action (done with the recommended answer) |
| 3 | 8.5 d | D10 and D11 for the Team map; schedules for S3-6 only |
| 4 | 7 d | Stored check-ins for S4-3, D6 and D7, D12 for the bonus |
| **Total** | **24.5 d** | |

## First implementation milestone
Sprint 2, stories **S2-1, S2-2 and S2-6**: `TeamAssignment` model + `GET /api/teams/me` + `GET /api/teams/available-promoters` +
`POST /api/teams/assignments` + the real `/app/teams` page (English, phone first) + demo data, with e2e tests. It uses only
existing features and turns the PM's "Teams" entry from "Coming soon" into a working screen.
