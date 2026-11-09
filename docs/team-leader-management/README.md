# Team Leader Management (Project Manager module)

> Status: **Sprints 2 to 4 implemented** (My team, Team map, 3D store, attendance, week planner, member page, PM dashboard, reports), see [Implementation status](#implementation-status).
> Analysis baseline: branch `oussema` = `main` at commit `f849bee` (2026-10-15).
> Companion document: [SPRINT_PLAN.md](SPRINT_PLAN.md).
> Links with the other modules, what is left to do on each side: [INTEGRATIONS.md](INTEGRATIONS.md).

## Implementation status

Built on 2026-10-15 with the recommended answers to D1 (the PM adds hired promoters), D4 (pool: name + skills; own team: + phone while current) and D9 (`/app/teams`). They can still be changed if the professor decides otherwise.

| Piece | Where | Verified |
|---|---|---|
| `TeamAssignment` model, two indexes | `src/models/TeamAssignment.ts` | e2e |
| Day helpers, computed status, overlap rule | `src/lib/teams/days.ts` | 4 unit tests |
| Scope rule, rules R1 to R5, R7, R8, R10, audit events `team.assigned`, `team.ended`, `team.cancelled`, `team.replaced` | `src/lib/teams/service.ts` | e2e |
| `GET /api/teams/me`, `GET /api/teams/available-promoters`, `POST /api/teams/assignments`, `PATCH /api/teams/assignments/:id/end`, `POST /api/teams/assignments/:id/replace` | `src/app/api/teams/**`, listed in `src/lib/openapi/registry.ts` | 17 e2e tests (`test/teams.e2e.test.ts`): roles, unhired PM, cross-PM 404, mass assignment, bad ids and dates, overlap 409, concurrent requests, cancel / end, inactive promoter, available list |
| `/app/teams` page: summary tiles, On duty / Upcoming / Recently finished, member cards (phone link, two-step end), "Add promoter" sheet | `src/app/(app)/app/teams/page.tsx`, `src/components/teams/*` | Browser at 375 px (dark) and 1440 px (light): no horizontal scroll, all targets ≥ 44 px, `lang="en"`, add and end flows, Esc closes the sheet |
| Whole signed-in area in English for the PM **and the Sales Promoter** (shell, nav, Teams, Missions, Reports, profile, notifications, tab titles, dates), French for every other role | `messages/en.json`, `src/i18n/locale.ts`, `src/i18n/request.ts`, `src/app/(app)/app/layout.tsx` | `src/i18n/messages.test.ts` (no missing English key), PM screens read in the browser, a Company account checked still French |
| Demo data | `npm run seed:team` (`scripts/seed-team.ts`, `SEED_TEAM_PM_*` in `.env`): 10 promoters, 6 real Tunis stores (Géant Tunis City, Monoprix, Monoprix Express La Marsa, MG Maxi, MG Proxi, Aziza Ben Arous) with their real building outlines from OpenStreetMap (© OpenStreetMap contributors, ODbL), schedules that change every day of the week | Run locally |
| **Team map** (`/app/map`, PM nav "Team map"): real map (MapLibre 6.11.2 + OpenFreeMap) with sky, fog and light, 3D buildings, each team store drawn **on its real building**: the OpenStreetMap outline picked with the pin is extruded with a grey roof, and the coral sign band, glass entrance and canopy go on its real facade, which the store view faces (a generic hypermarket with car park is drawn only when no outline is known; `map/store-kit.ts`, no model to download) with the neighbouring buildings faded in the store view; the **store name painted on the sign band** in real perspective (`map/sign-layer.ts`, a small custom WebGL layer); a **Map / Satellite / 3D photo switch**: Esri World Imagery under the labels (production needs an ArcGIS or MapTiler key), and **Google Photorealistic 3D Tiles** (the real buildings, photographed in 3D) drawn with deck.gl 9.4 over the map and moved with its camera, shown only when `GOOGLE_MAPS_API_KEY` or a free `CESIUM_ION_TOKEN` (Cesium ion streams the same Google tiles; community plan: personal, non-commercial, unfunded education, 1,000 root loads a month) is set, loaded only when chosen, with the "Google Maps" line and every tile's data attributions at the bottom (Map Tiles API policies); a refused key falls back to the drawn map with a message; choice remembered in the browser; **day selector** for the next 7 days (people per day on each chip, arrow keys work); intro camera flight, flight to a chosen store, "Show all"; avatar markers with a live dot today and "on duty / working" text, staggered entrance; summary line ("Today: 4 stores, 4 promoters", announced to screen readers); store card with promoters, **call** and **directions** buttons; list beside the map on desktop, Map / List switch and store sheet on phones; list fallback without WebGL or tiles; **"Map" link on each member card** opens the map on that promoter's store (`?focus=`) | `src/app/(app)/app/map/page.tsx`, `src/components/teams/map/*`, `src/lib/teams/map.ts` | Unit tests for day grouping and day lists; browser at 1440, 800 and 375 px, light and dark: intro (pitch 55°, bearing -17°), day switch, focus link, sheet, 44 px controls, no horizontal scroll |
| `storeName`, `location` and `footprint` (real building outline) on assignments; "Store" field and pin map in "Add promoter": tapping a building takes its OpenStreetMap outline (highlighted) and pins its centre | model, schemas, service, `add-promoter-dialog.tsx`, `map/pin-map.tsx`, `src/lib/teams/outline.ts` | e2e (pin needs a store, outline needs a pin and must be around it, ranges, unknown fields); unit tests for outline picking |

| **The Team map as a working tool** (answers "what is the map for?"): **stores that need cover**: a store staffed before and after a day but with nobody on it (a gap), or with only deactivated accounts, shows a dashed warning marker, comes first in the list with "Needs cover", and the day chip carries a warning sign ("1 store needs cover" in the summary); a store whose campaign has not started or is over is not a gap. **Find cover**: free hired promoters for the gap (whole gap or that day only), nearest first (straight line from the store they work at closest in time; only the PM's own team tells where someone works, so others come last), dashed lines with km on the map, one tap to assign. **Replace** on any promoter of the day (S3-3, S3-5): same list, the new promoter takes the rest of the period. **Plan my visits**: the day's stores in the shortest order (nearest neighbour + 2-opt, straight lines), numbered on the markers, the route and each leg in km on the map, total, and the road route in Google Maps (no origin sent: Google starts from the phone's position); it starts from the PM's position if they allow it, which never leaves the device | `src/lib/teams/map.ts`, `src/lib/teams/cover.ts`, `src/lib/teams/visits.ts`, `src/components/teams/map/cover-panel.tsx`, `visit-plan.tsx`, `store-map.tsx` (guide layer), `team-map-view.tsx` | Unit tests for gaps, gap days, candidate ranking, visit order and the Google Maps link; e2e for the replace route; browser at 1280 and 800 px: gap on Tue 20 at La Marsa, find cover, assign (then cancelled to keep the demo), replace panel, visit plan in 3D photo |
| **3D store plan** (S4-6, README 6.4 store view): "See inside" on a store (sheet on phones, store card in the list on desktop) opens the store **inside its real building** on the same map: no roof, low walls, the city buildings stepped aside, shelf rows in grey, a **coral block for each stand** (a flat outline when nobody is on it that day) and the **avatars of the day's promoters** on their stand, as focusable tags ("Aisle 7: Sarah Ben Ali"); tags that would overlap on screen are stacked. The panel lists every stand with its promoters (replace, call), or "Nobody on this stand": it is the plan's list equivalent; picking a stand in either highlights it in both and brings the camera closer. Stands are the places of the store's current assignments; until S4-7 stores a `floorSpot`, each is **placed from its name** (entrance by the door, "Aisle N" at the head of aisle N, corners at the back, the rest along the back wall), inside the real outline (`map/store-floor.ts`, a schematic plan that grows with big buildings). No new library: MapLibre `fill-extrusion` (D10 below). The day selector updates the stands; the 3D photo switches back to the drawn map while the plan is open (the inside is not in the photo, and no tiles are spent) | `src/components/teams/map/store-floor.ts`, `store-plan.tsx`, `store-map.tsx`, `store-kit.ts` (`floor`), `src/lib/teams/map.ts` (`places`) | Unit tests for stand grouping, placement (entrance, aisles left to right, corners, aisle numbers past the last aisle, L-shaped building, never outside, never stacked) and the drawn parts; browser at 1440 px dark, about 950 px light and 375 px dark: Géant Tunis City and Monoprix Express La Marsa, stand picking, day switch (two promoters on one stand), no horizontal scroll. Not checked: a real phone (frame rate), axe-core |
| **Place a stand on the plan** (S4-7): "Place on the plan" (or "Move") on a stand of the store plan shows a pin in the middle of the map, starting on the stand; the PM moves the map under it (drag, tap a spot, or arrow keys on the focused map) and taps "Place here", which is disabled while the pin is outside the building ("Move the pin inside the store"). The stand is then drawn exactly there, its row says "Placed by you", and "Place from its name" goes back to automatic placing. A stand is shared: `PATCH /api/teams/assignments/:id/spot` sets `floorSpot` (x across the store as you walk in, y from the shop front to the back, 0 to 1) on **every current assignment of the caller on the same store, pin and place** (any case), a newcomer on that stand (assign) and a replacement inherit it; `null` clears it; audited `team.stand_placed`. Stands placed from their name keep clear of placed ones | `src/models/TeamAssignment.ts`, `src/lib/teams/schemas.ts`, `service.ts` (`setSpot`), `src/app/api/teams/assignments/[id]/spot/route.ts`, `map/store-floor.ts` (`spotAt`, placed stands), `store-plan.tsx`, `store-map.tsx` (pin), `team-map-view.tsx` | Unit tests for tap to spot (inside, outside), a placed stand exactly at its spot with the others clear of it, the spot read from any assignment of the stand; e2e: every current assignment on the stand moves and no other, spelling ignored, newcomer and replacement inherit, reset, bad spots and smuggled fields 400, finished or storeless 409, another PM's same stand untouched, other roles 403, applicant PM `NOT_HIRED`, another PM's row 404; browser at about 1040 px dark (place, reset, pin outside after arrow keys) and 375 px (pin above the sheet, starts on the stand) |
| **Walk in the store** (the "manager's round", phases A, B and C): "Walk in the store" on the store plan dives the map camera to the shop entrance, then opens a full-screen 3D store at eye height (three.js 0.186 + React Three Fiber 9 + drei 10, downloaded only at that moment). The store is a **real-scale hypermarket built around the plan's stands** inside the real building outline (`walk/interior.ts`): double-sided gondolas with stocked shelves and end caps (products drawn on canvases, no brand logos, no download), department colours and hanging department signs, fridges along the back wall, checkouts at the front with a corridor from the entrance, rows of ceiling lights, tiled floor (mirror reflections on desktop), walls in the brand colours, soft contact shadows; each **stand** is a coral counter with a roll-up banner showing its name, a dashed floor ring when nobody is on it, and its **promoters as animated figures** (S4-8, D12): team outfit (cap and shirt in the brand colour, coral badge), neutral mannequin face so nothing is assumed about the real person, built from simple shapes (nothing to download); they breathe and shift their weight, turn their head to you within 10 m, **wave when the round arrives at their stand, then show their products** (`walk/pose.ts`, `walk/promoter.tsx`); frames are drawn only during the greeting. A **welcome banner with the store's name** hangs over the front of the store, facing whoever walks in. **Guided round**: walks the aisles (A* on a walking grid, never through shelves) from the entrance to every stand in the shortest order, faster on long legs, turns to face the promoter, shows their card (call, replace, find cover), waits 6 s and walks on; previous, pause, next. **Walk freely**: drag to look, tap the floor (or the minimap) to walk there, arrow keys or W A S D (Shift faster) with sliding collisions, "Go to a stand" buttons. Name tags over the promoters are real buttons, hidden behind shelves except the stand being walked to. Escape or "Leave the store" goes back to the plan. Reduced motion: no dive, jumps instead of walks, promoters keep still (no breathing or wave) but still face you. Phones and low-memory devices: no mirror floor, fewer pixels; if the browser drops the 3D, back to the plan with a message | `src/components/teams/map/walk/*` (`interior.ts`, `nav.ts`, `walker.ts`, `furnish.ts`, `geometry.ts`, `textures.ts`, `store-scene.tsx`, `store-walk.tsx`), `store-floor.ts` (`floorFrame`), `store-plan.tsx`, `store-map.tsx` (entrance dive), `team-map-view.tsx` | Unit tests for the layout (real-size gondolas inside the outline, fridges, checkouts, room around stands, plan positions kept, small-store spacing with a placed stand kept) and walking (every stand reachable, legs clear of shelves, around a gondola, stop facing the promoter, round order), promoter poses (head turn limits, wave then products then rest, nothing moving with reduced motion); browser at about 1500 px dark and light, 375 px: Géant Tunis City (about 300 m, round across the store), Aziza Ben Arous, Monoprix Express La Marsa (two stands, free walk, keys, tap to walk), no horizontal scroll; production build. Not checked: frame rate on a real phone |
| **Store check during the round** (inspection) and **Reports**: today, the guided round is an inspection: at each stand it waits for the PM, who checks four items (stand set up, products in stock, signage in place, promoter there and in uniform: "OK" or "Issue", native radios with icon and word) and may add a note (280 characters). Tags and minimap show "Checked" or "N issues"; a summary counts checked stands and issues, lists the issues at the end, and "Save the visit" stores it (`POST /api/teams/inspections`: one inspection per PM, store and day, saved again the same day it is updated; the store must be one of the PM's, 404 otherwise; who worked on each stand comes from the PM's own assignments, never from the request; audited `team.inspection_saved`). Reopening the store the same day starts from the saved checks. Another day the round only shows the stands. **Reports** (`/app/rapports`, PM): the visits of the last 60 days by day, each stand with its promoters (names only), every check and the note; other roles keep the "coming soon" screen. **More immersion**: departments by pairs of rows (fresh produce on wooden market tables with crates of fruit and vegetables, chest freezers, a telecom corner with phones and screens, wooden bakery shelves with bread, bottles in drinks, jars in dairy and beauty...), a stand named after a department ("Telecom corner", "Beauty aisle", in English or French) gets that department around it; anonymous shoppers pushing carts along the aisles near you (desktop only, never with reduced motion: they keep the scene drawn); on phones an on-screen joystick and "Phone look" (turn the phone to look around, with the permission iOS asks for); "Store sound", off by default (a murmur and checkout beeps made with Web Audio, nothing downloaded) | `src/models/StoreInspection.ts`, `src/lib/teams/inspections.ts`, `schemas.ts`, `src/app/api/teams/inspections/route.ts`, `src/app/(app)/app/rapports/page.tsx`, `src/components/app/coming-soon.tsx`, `walk/checklist.tsx`, `walk/controls.tsx`, `walk/shoppers.tsx`, `walk/furnish.ts`, `walk/textures.ts`, `walk/interior.ts` (`DEPARTMENTS`, `departmentOf`), `walk/store-walk.tsx` | E2e: save with promoters from the server, update the same day, store outside the team 404, bad checks, long note, empty list and smuggled fields 400, another PM at the same store never sees or changes it, other roles 403, applicant PM `NOT_HIRED`; unit tests for department names and placement; browser at about 1500 px: inspection loaded from a saved visit, tags with issues, Reports page, departments (drinks, bakery, dairy, telecom corner), shoppers. Not checked: phone look and joystick on a real phone, sound |
| **Any store, and its real 3D scan**: **"Add a store"** on the Team map searches real stores by name (OpenStreetMap Nominatim through `GET /api/stores/search`: shops and markets first, the building outline when known; on demand only, attribution shown, rate limited), the PM picks one, checks its building on the map (tap another building to change it) and **adds it to the shared catalog** (`POST /api/stores`; same name and pin twice is a 409). **The catalog is shared by every PM** (teams, visits and checks stay private): catalog stores appear on every Team map (marker "No promoter yet" with a store sign, card in the list), you can open their plan and walk in them; only who added a store can remove it. **3D scan**: in a store's plan panel, "Upload a 3D scan" takes a file made with a phone (.spz, .ply, .splat, .ksplat from Scaniverse, Polycam, Luma...; or a .glb mesh; at most 300 MB), sent straight from the browser to **Vercel Blob** (client upload through `POST /api/stores/{id}/scan/token`, then `PATCH /api/stores/{id}/scan` attaches it; locally without the token, the file goes to `.data/scans` through a development-only route). Walking in then shows **the real store** ("Real scan" / "Drawn store" switch), drawn by **Spark** (Gaussian splats on three.js, loaded only for a scan) or three.js's GLTF loader. A new scan is **stood upright with its floor at 0 automatically** (the up axis giving the clearest floor); **"Align the scan"**: "The entrance is here" (walk to the entrance in the scan, look in, tap), up axis, turn, floor, size, saved for every PM (`PATCH /api/stores/{id}/scan/settings`). **Walking in the scan avoids its shelves and walls**: a walking grid is built from the scan's own points (whatever stands between knee and head height), used by the guided round, tap to walk, keys and the minimap (which shows the scan's free and blocked areas). **Stands in the scan**: "Place the stand in front of me" puts a stand where it really is (shared by every PM); stands not placed yet wait on free spots ahead of the entrance. The scan is downloaded by the page (so a session refreshed on the way is fine), with a progress percentage; if the device can't show it, the drawn store takes over with a message. Also fixed on the way: the client now refreshes an expired 15-minute session once and retries (docs/AUTH.md), so saving a visit after a long walk works, and the sign-in page shares that single refresh (two parallel refreshes ended the session) | `src/models/Store.ts`, `src/lib/stores/*`, `src/app/api/stores/**`, `src/components/teams/map/add-store-dialog.tsx`, `scan-panel.tsx`, `pin-map.tsx` (`focus`), `walk/scan-store.tsx`, `walk/scan-nav.ts`, `walk/store-walk.tsx`, `src/lib/teams/map.ts` (catalog merged into the day's stores), `src/lib/client/api.ts` (`refreshSession`, `sessionFetch`), `src/components/auth/login-form.tsx` | E2e (8): catalog roles (403, `NOT_HIRED`), add once and shared (409 for the same store, `mine`), removal only by who added it, bad stores and smuggled fields, search mocked (shops first, outline, viewbox, User-Agent) and search down (502), local scan upload, attach, alignment and stand spots by another PM, removal rights and file removal, foreign URLs, bad files and settings without a scan; unit tests for points placement, floor, walking grid around a shelf, unplaced stands, "The entrance is here", alignment guess, catalog merge; browser at about 1500 px: real search "Carrefour La Marsa" added and drawn on its building, a synthetic 154,000-splat scan uploaded through the panel, stood upright automatically, entrance set, alignment saved, walked around its shelves, stand placed in it. **Not checked**: a real Scaniverse scan, upload to Vercel Blob (needs the token), a real phone |
| **Stands from ready-made models** (branded): in a catalog store, **"Add a stand"** (store plan panel) or **"Add a stand here"** (in the walk, in front of you: on the drawn store or inside the scan) opens an editor with **six 3D models** (counter with roll-up banner, promo island with a four-sided sign, totem with a tablet, end-of-aisle shelf, pop-up booth, phone bar with a light box) and the brand: **name, slogan, two colours, logo** (PNG, JPG or WebP up to 2 MB, sent like the scans to Vercel Blob or the local disk), with a **live 3D preview** that turns (still with reduced motion). The stand is shared by every PM (`POST/PATCH/DELETE /api/stores/{id}/stands`); **promoters whose assignment place has the stand's name stand on it** and wear its colours. "Brand it" turns a stand that only came from assignments into a branded one (same name, same spot); "Customize", "Remove" (confirmed), "Place on the plan" work on it. The plan draws a branded stand in its brand's colour; in the walk, each model has its own footprint for walking around it, its own promoter spots, text in white or near black for contrast on the brand colour | `src/models/Store.ts` (`stands`), `src/lib/stores/*`, `src/app/api/stores/[id]/stands/**`, `src/components/teams/map/stand-editor.tsx`, `store-files.ts`, `store-plan.tsx`, `store-floor.ts`, `walk/stand-kit.ts`, `walk/stand-models.tsx`, `walk/stand-preview.tsx`, `walk/textures.ts` (`brandTexture`), `walk/nav.ts`, `walk/store-walk.tsx` | E2e (3 more): roles (403, `NOT_HIRED`), add, customize and remove by any PM, unique names in any spelling (409 `STAND_EXISTS`), renaming moves its spot in the scan, logo only from this store's folder (not a scan, not another store, not SVG), old logo removed when replaced and with the stand, bad models, colours and smuggled fields; unit tests for template stands merged with assignments, model footprints and promoter spots turned with the stand, text colour on brand colours; browser at 1280 px: a phone bar with a logo added from the plan, a staffed stand branded as a pop-up booth from the walk (promoter in the brand's colours), all six models in the preview, "Add a stand here" on the drawn store and in the scan, placed on the plan, removed. **Not checked**: logo upload to Vercel Blob (production), a real phone |
| **Promoters on each stand**: **"Promoters"** on every stand (store plan list and the walk's stand card, any store on the map) opens the stand's team: who is on it on any day (not only the map's day) with their skills, days and phone while current; **Change** their days (the first day only before it starts) or **move them to another stand** of the store, **Take off the stand** (a planned assignment is cancelled, an active one ends today), and **add one or more promoters** at once for chosen days. Only promoters free on all those days are listed, **those whose skills fit the stand first** ("Good fit: Telecom" for a phone bar or a telecom corner, "Tasting" for a dairy or snacks stand, "Beauty" for a beauty stand), then those working nearby ("Already works at this store"). The stand editor does the same: pick promoters while creating a stand (added once it is saved), manage them while customizing it. **Renaming a stand keeps the caller's promoters on it** (other PMs' teams are never touched). Profiles (name, phone, skills) stay with the promoter and HR: shown, not edited | `src/app/api/teams/assignments/[id]/route.ts`, `src/lib/teams/service.ts` (`updateAssignment`, `renameStandPlace`), `src/components/teams/map/stand-team.tsx`, `stand-fit.ts`, `stand-editor.tsx`, `store-plan.tsx`, `walk/store-walk.tsx` | E2e (3 more, and access checks): days and stand changed with the new stand's spot, no place, first day kept once started, never in the past, overlap with the promoter's other assignment (409 `ASSIGNMENT_CONFLICT`), over (409), smuggled fields, another PM's assignment (404), rename moves only the caller's assignments; unit tests for skill fit; browser at 1280 px: two promoters added to a phone bar, one moved to another stand with a shorter period (stands there in the brand's colours), one taken off (ended today), a new stand created with the two Telecom promoters picked first, the walk's "Promoters". **Not checked**: a real phone |
| **Stands only where they can stand** (placement rules, the same on the plan, in the drawn 3D store and in a scan): never outside the store or against a wall (room round the stand), never on another stand (3.6 m apart at least, more in a big store), never in the way in (a corridor in front of the door), and in a scan never in a shelf or a wall the scan saw. A spot that breaks a rule moves to **the nearest free spot**: on the plan a dashed ring shows it before confirming, with the reason ("Too close to Aisle 7", "This keeps the entrance clear", "Against a wall or outside the store") and "Place at the free spot"; in the walk "Add a stand here" and "Place the stand in front of me" take the nearest free spot ahead (or say there is none). Stands placed from their name follow the same rules (an "Entrance" stand now stands beside the way in, not in it); stands waiting in a scan spread on free spots instead of piling up; two stands placed on top of each other before the rules are pushed apart in 3D. **Smoother on the way**: the plan's shelves make room around stands like the 3D store (a stand never looks inside a shelf), a new stand opens the pin at once to put it where it really is, an empty stand says who comes next ("Nobody that day. Next: Hamza Kefi from Mon 26 Oct"), and the pin stays above the phone sheet when the screen turns | `src/components/teams/map/placement.ts`, `store-floor.ts` (`planRoom`, `placementAt`, shelves around stands), `store-map.tsx` (dashed ring, resize), `team-map-view.tsx`, `store-plan.tsx`, `walk/scan-nav.ts` (`scanRoom`), `walk/store-walk.tsx`, `walk/interior.ts` | Unit tests (4 more): reasons, snapping to the nearest good spot from a stand, the doorway, a wall and outside, no spot in a store too small, plan placement on a real outline and a moved spot staying put; browser: a stand moved off another one with the dashed ring, a wall case, a new stand opening its pin, every automatic spot fitting, stands spread in the scan. **Not checked**: a real phone |
| **Promoters always land on their stand**: "Add promoter" on My team now picks **the store from the stores the PM knows** (the shared catalog and their team's stores) **and its stand from a list** (the catalog's stands and the places in use), with one or more promoters at once, so they appear on that stand of the Team map (before, a typed store and a hand-dropped pin made a separate marker); a store not on the map yet can still be typed and pinned. In a stand's "Promoters", ticking then **"Add and close"** adds them ("Done" no longer drops the picks), and those added show at once with their first day; in the stand editor, picked promoters are added even if the logo upload fails, with the reason when one could not be (busy, or not available). **"Add a stand" works on any store** (plan and walk): a store not in the shared catalog is added to it on the fly. In the walk, **"Add a stand and promoters here"** creates a stand at a spot you like with its promoters in one go | `src/lib/teams/map.ts` (`knownStores`), `src/components/teams/add-promoter-dialog.tsx`, `src/app/(app)/app/teams/page.tsx`, `src/components/teams/map/stand-team.tsx` (`addToStand`, `addedMessages`), `stand-editor.tsx` (`inCatalog`), `store-plan.tsx`, `walk/store-walk.tsx` | Unit test for known stores (catalog and team stores once, their stands once each); browser: two promoters added from My team on a catalog stand (exact store, pin and stand), "Add and close" in a stand's Promoters, a stand with a promoter added to a store that was not in the catalog, the walk's button. **Not checked**: a real phone |

| **Attendance (check-ins)** (S4-3, D8): the promoter's **Missions** page is real: today's team missions (store, stand, shift, project manager) with **"Check in"** (position asked on tap; if refused, "Check in without my location"), and the next 7 days. `POST /api/teams/check-ins` takes one check-in per assignment and day, from 2 h before the shift to its end (409 `ALREADY_CHECKED_IN`, `TOO_EARLY`, `SHIFT_OVER`, `NOT_TODAY`); **only the distance to the stand's pin is stored, never the position**, and "on site" is within 300 m (+ the phone's accuracy up to 200 m). Assignments have a **shift** (`09:00` to `17:00` by default, store time Africa/Tunis), set in "Add promoter", taken from the job offer when the PM accepts an applicant. Rules (`attendance.ts`): present, **late** after 15 minutes, **not checked in** once the shift started 15 minutes ago, absent once it is over | `src/models/TeamCheckIn.ts`, `src/lib/teams/attendance.ts`, `presence.ts`, `src/app/api/teams/check-ins`, `missions`, `src/components/app/mission-check-in.tsx`, `src/app/(app)/app/missions/page.tsx`, `src/lib/applications/service.ts` (offer hours) | Unit tests (store clock, presence, window, on site, rates); e2e: own mission only (404), once a day, late worked out by the server, far away marked off site, no position accepted, not today 409, bad shift and smuggled fields 400, nothing but the distance stored |
| **Today's missions for the PM** (S4-5) and **alert** when a promoter has not checked in: `/app/missions` (PM) lists the team's missions of a day, who needs attention first (not checked in, late, absent, not started, present) with the check-in time, minutes late, on site or distance, call, profile and "Find cover" (map); a red alert lists who has not checked in; previous / next day; refreshes every minute. The alert also reaches the **notification bell** once per promoter and day (made when the PM's notifications are read, like the promoters' reminders: no scheduled job) | `src/components/teams/today-view.tsx`, `auto-refresh.tsx`, `presence-badge.tsx`, `src/lib/teams/alerts.ts`, `src/lib/notifications/service.ts`, `src/models/Notification.ts` (`CHECK_IN_MISSING`), `GET /api/teams/me/attendance` | E2e: order and counts, one alert however often it runs, another PM sees nothing |
| **Week planner** (S3-1): `/app/teams/week`, tabs "My team / Week planner"; phones: one card per day (who, where, hours, "X needs cover"); desktop: promoter by day grid with the store, stand and hours in each cell, today highlighted, gaps per day; previous / next / this week | `src/lib/teams/week.ts`, `src/app/(app)/app/teams/week/page.tsx`, `src/components/teams/team-tabs.tsx`, `GET /api/teams/me/week` | Unit tests (Monday start, finished and cancelled assignments, gaps from today on, grid rows); e2e |
| **Conflict before submitting** (S3-2) and **skill filter** (S2-4): "Add promoter" also lists the promoters **busy** on the chosen days with the dates that clash ("Already assigned: Mon 3 Nov to Wed 5 Nov") and filter chips by skill; hours of the shift; **"Use a planning"** fills the days and hours from one of the PM's job offers and its campaign (S3-6) | `add-promoter-dialog.tsx`, `GET /api/teams/busy-promoters` (dates only, no store or manager), `GET /api/teams/plannings` | E2e: busy dates, other PM's offers and closed offers left out |
| **Member page** (S3-4): `/app/teams/[promoterId]` (name links on cards, Missions, planner, reports): level and rating, skills, phone while current, attendance rate, on time, late and absent days, current assignments (end, evaluate, map), the last 14 working days with their check-in, and the full history with "came X of Y days" and the evaluation. 404 for someone never in the team | `src/app/(app)/app/teams/[id]/page.tsx`, `GET /api/teams/members/:id` | E2e: attendance counts, other PM 404, bad id 400 |
| **PM dashboard** (S4-1, D6): `/app` is now the PM's home ("Dashboard" first in the nav): today's checked in / late / not checked in (alert), attendance of the last 30 days, the team (people, working today, starting soon, inactive), stores needing cover in the next 7 days, store visits and issues. Only the PM's team; other roles' dashboards unchanged. The phone bottom nav now has a working **"More"** menu (4 items + More), which the PM's 6 entries and the Company's 7 needed | `src/components/teams/pm-dashboard.tsx`, `src/app/(app)/app/page.tsx`, `src/lib/nav.ts`, `src/components/app/app-shell.tsx`, `GET /api/teams/me/indicators` | E2e: numbers and alerts scoped to the caller |
| **Attendance and coverage report** (S4-4, D7): Reports has two tabs, "Attendance and coverage" (default) and "Store visits". Period form (plain GET; last 7, 30, 90 days; 92 days at most): totals, per promoter (days, on time, late, absent, attendance, punctuality, average lateness; lowest first, "low" under 80 %), per store (days covered out of days planned) | `src/components/teams/attendance-report.tsx`, `src/app/(app)/app/rapports/page.tsx`, `GET /api/teams/reports/attendance` | E2e: per promoter and store, period over 92 days 400 |
| **Permissions and isolation** (S4-2): every new route is `PROJECT_MANAGER` only (the check-in and missions routes `SALES_PROMOTER` only), scope from the principal in each query | `test/presence.e2e.test.ts` | Matrix: 5 other roles 403 on every new PM route and on the promoter routes, applicant PM `NOT_HIRED` on each, another PM gets empty lists and 404 |
| Demo data: shifts per assignment and a check-in history (on time, a few late, a few absences); today Nour Ben Salah does not check in, so the alert shows once her shift has started | `scripts/seed-team.ts` | Run locally |

| **The mission cycle between the PM and the promoter** (both sides of one module): **(1)** the PM adds, changes, cancels, ends or hands over a mission, the promoter gets a notification ("New mission", "Mission changed", "Mission cancelled"...) with store, days and hours; **(2)** the day before, the existing reminder; **(3)** the promoter can say **"Je ne peux pas venir"** for today or a later day of the mission (reason: sick, transport, family, other, and a note): the PM is notified at once, the day shows "Absence reported" on Today's missions, the dashboard (today and the next 7 days), the week planner and the member page, and **the stand becomes a gap** on the Team map and the planner ("Needs cover", Find cover); a check-in that day cancels it; **(4)** check-in (above); **(5)** the PM's store check sends each promoter of a stand with issues what to fix ("Your stand was checked: 2 things to fix", with the PM's note); **(6)** **check-out** ("Pointer mon départ"): hours worked on both sides (Today's missions, member page, report, dashboard); **(7)** after the evaluation, the promoter's **"Mon suivi"** shows the same numbers the PM sees (on time, attendance, hours, rating, level, last days, last evaluations). The promoter's Missions page was redesigned: today's mission card (store, stand, hours, live status), the day in three steps (arrival, on duty, departure, lateness shown), one main action at a time, call their PM, directions (Google Maps, store coordinates only), the coming days with reported ones crossed out | `src/models/TeamAbsence.ts`, `TeamCheckIn.ts` (`leftAt`), `src/lib/teams/notices.ts`, `presence.ts` (`checkOut`, `reportAbsence`, `myHistory`), `alerts.ts`, `map.ts` (`worksOn`, gaps), `service.ts` (`absentDays`, notices), `inspections.ts`, `POST /api/teams/check-outs`, `POST /api/teams/absences`, `GET /api/teams/missions/history`, `src/components/app/mission-check-in.tsx`, `absence-form.tsx`, `upcoming-mission.tsx`, `src/app/(app)/app/missions/page.tsx` | E2e (5 more): mission notices, check-out once after check-in and seen by the PM, absence reported (own mission only, today or later, within the mission, once, reasons only), PM notified with the note, no "not checked in" alert then, dashboard and Today, a check-in cancels it, store check feedback only to the stand with issues, the promoter's record equals the PM's numbers; unit tests for reported presence, worked time, gaps on absence days; browser at 375 px: promoter page, absence sent from the phone, PM dashboard and planner showing it |
| Demo: the PM has a phone (promoters call them), demo promoters have a complete profile, check-outs in the history, Yasmine's absence reported for in two days. `SEED_TEAM_PROMOTER_PASSWORD` (optional, in `.env`) lets you sign in as Sarah Ben Ali (`demo.promoter1@thirdeye.local`) to show the promoter's side | `scripts/seed-team.ts`, `.env.example` | Run locally |

| **Offline (promoter)**: in a store the network often drops. The Missions page is kept on the phone by the service worker (`OFFLINE_PAGES`, version v20) and check-in, check-out and "Je ne peux pas venir" work **without a network**: kept on the phone (`missions.offline.queue`) with the time they happened (and the GPS position, which works offline), shown at once on the card ("Gardé sur le téléphone"), sent by themselves when the network is back (banner "Hors ligne" / "N actions en attente", "Envoyer maintenant"). The server takes the **phone's time** (`at`) only from the last 18 hours and never in the future; lateness is that of the moment it was taken; the PM sees "taken offline". Sending twice is harmless (one check-in, one check-out, one absence per day). Cleared at logout | `src/lib/teams/offline-queue.ts`, `src/components/app/use-mission-queue.ts`, `offline-sync.tsx`, `mission-check-in.tsx`, `absence-form.tsx`, `public/sw.js`, `presence.ts` (`whenOf`), `TeamCheckIn.offline` | Unit tests (queue: once, order, stop without network, refused dropped); e2e: future and too old refused, lateness from the phone time, `offline` seen by the PM, check-out never before the arrival |
| **The map, both sides**: the promoter's mission card shows **their stand in the store** (`flatPlan`, the same layout as the PM's 3D plan and walk-through: real building outline, shelves, every stand, theirs pulsing, entrance at the bottom) and says it in words ("Aisle 7 : au fond à gauche, en entrant par l'entrée principale"); stand names only, no colleague's name. The PM's **Team map** shows each promoter's check-in today (checked in at, late, not checked in, absence reported) and a store with someone not checked in comes first ("1 not checked in") | `src/components/teams/map/store-floor.ts` (`flatPlan`), `presence.ts` (`standPlan`), `src/components/app/stand-plan.tsx`, `src/app/(app)/app/map/page.tsx`, `map/store-list.tsx` | E2e: each promoter's own stand marked, no names; browser at 375 px and 1280 px |
| **Richer screens**: PM dashboard with three progress rings (checked in today, attendance and on time over 30 days) and attendance per day for 14 days (stacked bars in the status colours, tooltip, legend with signs); Reports with the same chart over the period and a **presence calendar** (one line per promoter, one square per day, sign and colour, title per square), the table kept below; member page and the promoter's "Mon suivi" with rings and a two-week grid. Charts follow the data-viz rules: status colours only for status, signs and words with every colour, a table or text equivalent, 2 px gaps, recessive grid | `src/components/teams/attendance-trend.tsx` (recharts), `charts.tsx` (`Ring`, `PresenceLegend`, `PresenceCalendar`, `PresenceWeeks`), `presence.ts` (`byDay`, `days`, `trend`) | Browser: dashboard, report, promoter page at 375 px (no page overflow: the calendar scrolls in its card) |

| **End-of-day report** (promoter ↔ PM): the promoter's **Rapports** page (was "coming soon") lists the days they worked with no report first, each with a phone-friendly form (shoppers spoken to, samples, units sold with − / + buttons; stock left: enough, low, out; a note), then the reports sent (editable for 3 days). "Écrire mon rapport de la journée" appears on the mission card once they checked out. The PM gets a **"Field reports"** tab in Reports (totals, stock alerts, days worked without a report, units sold per day, each report by day with promoter, store, figures, stock and note), the report on the promoter's card in Today's missions, and a **stock alert** in the bell when a report says low or out. Also off-site check-ins notify the PM ("checked in 13.4 km from the stand") and Reports counts them ("Off site"). The promoter's bottom nav labels no longer get cut ("Offres", "Candidatures") | `src/models/TeamDayReport.ts`, `src/lib/teams/day-reports.ts`, `notices.ts` (`notifyStock`, `notifyOffSite`), `PUT/GET /api/teams/day-reports`, `GET /api/teams/day-reports/mine`, `src/components/app/day-report-form.tsx`, `my-day-reports.tsx`, `src/components/teams/field-reports.tsx`, `sales-trend.tsx`, `today-view.tsx`, `src/app/(app)/app/rapports/page.tsx` | E2e: only a day worked (409 `NOT_CHECKED_IN`), own assignment only, today or the 3 days before, corrected not duplicated, bad numbers, stock and smuggled fields 400, stock alert once, the PM's totals and Today's missions, another PM sees nothing, roles; browser at 375 px (promoter) and 1280 px (PM) |

| **Basic actions without the map or the 3D walk**: **Check the stand** (Today's missions, on each promoter's card) and **New store visit** (Reports, Store visits): the walk's four items and note for every stand of a store, saved with the same `POST /api/teams/inspections` (same Reports, same feedback to the promoters; a visit started in the walk is finished here and the other way round). **Replace** (Today's missions for a promoter not checked in, absent or reported; My team and the member page for any current assignment): the promoters free for the rest of the period, same skills first, one pick. **Edit** an assignment (last day, first day before it starts, hours, stand in the same store; a clash shows the dates). In the walk, **"Go straight to a stand"** in both modes: the PM is taken to that stand at once with its check-list, instead of waiting for the guided round to get there | `src/components/teams/store-check-dialog.tsx`, `replace-dialog.tsx`, `edit-assignment-dialog.tsx`, `member-card.tsx`, `today-view.tsx`, `src/lib/teams/inspections.ts` (`checkableStores`), `walk/store-walk.tsx` (`jumpTo`) | E2e: edit days, hours and stand, bad shift 400 (inspection and replace routes already covered); browser at 1280 px: stand checked and saved from Today's missions (then "Update today's visit"), Replace lists Ines first (same skill). Not checked in the browser: the walk's "Go straight to a stand" (typecheck and lint only) |

| **Store check, person by person**: set up, stock and signage stay per stand; **"there and in uniform" is checked for each promoter on the stand** (form and 3D walk). The server keeps only promoters really on that stand that day, stores `promoterChecks` and the stand's summary in `checks.promoter` (issue if anyone has one), so visits saved before read the same. Each promoter gets the stand's issues plus only their own "tenue et présence"; Reports shows one line per person and counts each one's issue | `src/models/StoreInspection.ts` (`promoterChecks`), `src/lib/teams/inspections.ts` (`promoterSummary`), `schemas.ts`, `notices.ts` (`notifyInspection`), `walk/checklist.tsx` (`toStandBody`), `store-check-dialog.tsx`, `walk/store-walk.tsx`, `src/app/(app)/app/rapports/page.tsx` | E2e: two promoters on one stand, one issue: summary issue, one issue counted, only that promoter notified, someone not on the stand ignored, bad id 400; browser: the form shows each promoter of the stand |

| **Offline, fixed and completed**: the service worker kept the promoter's pages but no longer served them without a network (the code reading the kept page had been lost; a reload offline showed the offline screen). It serves them again, only pages saved when the promoter's app asks (never on a visit, so a PM opening the same address keeps nothing on the device), and Rapports is one of them (`VERSION` v21). The **end-of-day report** joins the offline queue (sent with PUT; a correction offline replaces the version waiting); the Rapports page shows "En attente d'envoi" and the sync banner. Tab titles follow the reader's language ("Dashboard" / "Tableau de bord", "Reports" / "Mes rapports") | `public/sw.js`, `src/lib/teams/offline-queue.ts` (`METHODS`), `use-mission-queue.ts`, `day-report-form.tsx`, `my-day-reports.tsx`, `src/app/(app)/app/page.tsx`, `rapports/page.tsx` | Unit tests (queue: latest report kept, PUT), `pwa.test.ts`; browser: tab titles, 3D walk "Go straight to a stand" and the person-by-person check-list. Not checked: a kept page offline (the service worker runs only in a production build) |

| **Briefs** (PM → promoters): a "Briefs" tab next to My team and Week planner: write to the whole team, the promoters of one store or one promoter (who receives it is worked out by the server from the current assignments), see brief by brief who read it and when, and their answers. The promoter sees "Consignes" at the top of Missions (unread first), taps "Bien reçu" and can answer; both sides are notified | `src/models/TeamBrief.ts`, `src/lib/teams/briefs.ts`, `POST/GET /api/teams/briefs`, `GET /api/teams/briefs/mine`, `PATCH /api/teams/briefs/:id/read`, `POST /api/teams/briefs/:id/reply`, `src/app/(app)/app/teams/briefs/page.tsx`, `brief-composer.tsx`, `src/components/app/my-briefs.tsx` | E2e: recipients from the server (store, team), read once, answer, notices both ways, another PM sees and reaches nobody, roles; browser: brief sent to a store, read by the promoter |
| **Daily goals**: the PM sets units sold and shoppers per day on an assignment (Add promoter, Edit; kept on a replacement); the promoter sees "Objectif du jour" on the mission and a live progress bar in their report; the PM sees "14 / 15", "Goal reached" or "% of goal" on each report, "Sales goals reached" in Field reports and in Today's missions | `TeamAssignment.goals`, `attendance.ts` (`goalsOf`), `service.ts`, `presence.ts`, `day-reports.ts`, dialogs, `day-report-form.tsx`, `field-reports.tsx` | E2e: set, seen, reached then not after a change, bad goal 400; browser: goal on the promoter's mission |
| **Stand photos**: once checked in, the promoter takes up to 3 photos of their stand a day (back camera; resized to about 150 KB on the phone, a JPEG checked from its bytes), removable the same day; the PM sees them in Today's missions and on the day reports (open full size). Kept in the database (a production setup would move them to the file storage) | `src/models/TeamPhoto.ts`, `src/lib/teams/photos.ts`, `POST /api/teams/photos`, `GET/DELETE /api/teams/photos/:id`, `stand-photos.tsx`, `photo-strip.tsx` | E2e: not before check-in, PNG refused, own mission only, PM sees, other promoter and other PM 404, 3 a day, removal |
| **Hours export**: "Export the hours (CSV)" in Reports: one line per promoter and working day (store, stand, shift, arrival, departure, worked h:mm and hours, attendance, minutes late, off site, absence reported, taken offline), semicolons and a byte order mark for a French Excel | `presence.ts` (`attendanceCsv`), `GET /api/teams/reports/attendance/export`, `attendance-report.tsx` | E2e: headers and file name, a line per day worked, another PM gets the header only, roles, period limit |
| **Offline, more**: the promoter's "Bien reçu", answers and stand photos join the offline queue (shown as waiting until sent). The **PM gets a read-only offline copy** (today's missions with who checked in, the team with phone numbers to call), saved at each visit online of the dashboard or Today's missions, shown by the service worker on `/offline/equipe` instead of a PM page without a network, only when this phone holds a PM copy (a mark the app sets, so other roles keep the plain offline screen), removed at logout (`VERSION` v23). The hours export uses words ("On time", "Late", "Sick"), not codes | `offline-queue.ts` (`pathOf`, `METHODS`), `use-mission-queue.ts`, `src/lib/teams/offline-copy.ts`, `team-offline-copy.tsx`, `offline-team.tsx`, `src/app/offline/equipe/page.tsx`, `public/sw.js`, `app-shell.tsx` | Unit tests (queue: brief read once, latest answer, photos each sent; copy parsing). Not checked in a browser: the offline pages (the service worker runs only in a production build) |
| **Fixes on goals, photos and offline**: a report keeps **the goal of its day** (`TeamDayReport.goals`), so changing a goal no longer rewrites past reports ("Goal reached" stays true for the days it was). When the phone is full and cannot keep an action taken offline (check-in, absence, report, answer, photo), the screen says so instead of losing it quietly. A photo is served byte for byte | `TeamDayReport.ts`, `day-reports.ts` (`goalOfReport`), `offline-queue.ts` (`sameAction`), `use-mission-queue.ts` (`add` says if it was kept), the promoter forms | E2e: goal raised after a report, old report unchanged; photo length; unit test: full storage keeps nothing |
| **Weekly hours approval** (new tab "Hours" next to My team, Week planner and Briefs): each promoter's week day by day (arrival, departure, checked time, what counts). A day checked in but never checked out (2 h after the shift) is "No departure" and blocks the week; the PM **sets the time of a day** with a reason (the check-in itself never changes; the promoter is notified with the note), then **approves the week** ("Approve 15 h 45"); an approved week is copied as approved and locked until "Reopen". The promoter sees **"My hours"** on Missions (approved or waiting, the days, the PM's note). The hours CSV gets "Hours that count", "Correction note" and "Week approved on"; the dashboard says how many days of last week still have no departure | `src/models/TeamHoursFix.ts`, `TeamTimesheet.ts`, `src/lib/teams/hours.ts`, `hours-rules.ts`, `GET /api/teams/hours`, `PUT /api/teams/hours/fixes`, `POST /api/teams/hours/approvals`, `DELETE /api/teams/hours/approvals/:id`, `GET /api/teams/hours/mine`, `src/app/(app)/app/teams/hours/page.tsx`, `src/components/teams/hours-actions.tsx`, `src/components/app/my-hours.tsx` | Unit tests (day states, the 2 h grace, sheet states, corrections first); e2e (6): roles and unhired PM, a day to fix then approve, locked then reopened, another PM sees and changes nothing, a shift still running blocks it, the CSV columns; browser at 390 px: fix in the dialog (reason required), approve, promoter's "My hours" with the note, axe on every step |
| **Days a promoter can't work**: on Missions, "Days I can't work" (from, to, a note for themselves). On those days the promoter is **not offered as free** (Add promoter, Replace, Find cover), "Add promoter" names them with the dates only ("Said they can't work: ..."), and adding or stretching a mission onto them is refused (409 `PROMOTER_UNAVAILABLE`). Not over a day of their own mission (409 `HAS_MISSION`: "I can't come" is for that) | `src/models/TeamUnavailability.ts`, `src/lib/teams/unavailability.ts`, `service.ts` (`assertFree`, free and busy lists, `updateAssignment`), `GET/POST /api/teams/unavailability`, `DELETE /api/teams/unavailability/:id`, `src/components/app/my-unavailability.tsx`, `add-promoter-dialog.tsx` | E2e (2): only promoters, dates checked, kept out of the free list, named without the note, assign and extend refused, not over a mission, removed only by them |
| **Day swap between promoters**: on Missions, "Swap a day": the promoter picks a day of their coming missions and a **free colleague of the same team** (no mission, no day off that day), with a message. The colleague takes it or declines; once taken, the PM sees **"Day swaps to approve"** on the Week planner (and a line on the dashboard) and approves or refuses. Approved: the colleague gets a one-day mission on the same stand, hours and goals, and the day leaves the asker's mission (shortened, split in two, or cancelled); everything is checked again at that moment (day not over, no check-in, colleague still free) and undone if a step fails. Everyone is notified at each step | `src/models/TeamSwap.ts`, `src/lib/teams/swaps.ts`, `POST/GET /api/teams/swaps`, `GET /api/teams/swaps/mine`, `GET /api/teams/swaps/colleagues`, `DELETE /api/teams/swaps/:id`, `PATCH /api/teams/swaps/:id/answer`, `PATCH /api/teams/swaps/:id/decision`, `src/components/app/my-swaps.tsx`, `src/components/teams/swap-requests.tsx` | E2e (4): roles, only free team colleagues, ask once a day, answer once, another PM sees nothing, split in the middle, shortened at the start, declined / cancelled / refused change nothing, refused when the colleague is no longer free; browser at 390 px: ask, take, approve, the colleague's Missions, axe |
| **Mission summary and PDF**: "Summary" on each started mission of a member page: attendance and hours that count (corrections included), units sold, shoppers and samples against the daily goals ("Reached 1 of 2 days (90%)"), stock alerts, stand photos, store checks of that stand with their notes, the evaluation, day by day. **"Download the PDF"** gives an A4 summary for the brand (pdf-lib, made on request, never stored; Latin-1 only, other characters become "?") | `src/lib/teams/summary.ts`, `summary-pdf.ts`, `GET /api/teams/assignments/:id/summary`, `GET /api/teams/assignments/:id/summary/pdf`, `src/app/(app)/app/teams/summary/[id]/page.tsx` | Unit tests (PDF readable, more pages for long missions); e2e (3): numbers of a finished mission, the PDF file, only its manager; browser: summary at 390 px, axe, PDF downloaded |
| **Consistency pass (one scenario from start to end)**: **swaps**: a request whose day is over (today: once the shift ends) or no longer in the asker's mission (cancelled, ended, shortened, replaced, split) becomes **"No longer possible"** (`expired`) instead of waiting forever; a colleague accepts only when free (no mission, no day off, no other swap taken that day: 409 `BUSY`), is then no longer offered as free that day, can **withdraw** until the PM decides, and cannot say they can't work that day (409 `HAS_SWAP`); a second swap of a mission still goes through after the first split it; days already asked for are not offered again. **Hours**: one figure everywhere: the dashboard, Reports, the member page, the promoter's record and the summary count **the hours that count** (the PM's corrections), like the Hours tab; a week with a day without a departure says "1 day to fix" first, even while it runs; the dashboard counts those days this week and last week and opens the right week; an approved week takes no new working day (adding, stretching, replacing or a swap: 409 `WEEK_APPROVED`, reopen it first). **Other**: the dashboard's coming absences leave out days the PM already settled (replaced, ended, cancelled); the promoter is asked for today's report only once checked out or the shift is over; the summary uses each report's goal, else the mission's (as Field reports); "Evaluate" starts from the real attendance, punctuality and hours; the PM's offline page reads its words from the messages file | `swaps.ts` (`expireStale`, `swapDayOver`), `unavailability.ts`, `service.ts` (`assertWeeksOpen`), `presence.ts` (`paidMin` per day), `hours-rules.ts`, `day-reports.ts`, `summary.ts`, `evaluate-dialog.tsx`, `offline/equipe` | E2e: expiry after the mission is cancelled and for a past day, accept only when free, withdraw, `HAS_SWAP`, two swaps of one mission, approved week refuses a new day until reopened, settled absence left out, today's report after check-out; unit: day-to-fix state, end of shift; browser: hours table labels on desktop, swap days of a running mission, "Evaluate" prefilled (15.75 h, came, on time) |
| **Missions tied to campaigns (link with the other modules)**: a mission can come from one of the PM's **job offers** (recruitment) and then belongs to **its campaign** (campaigns module), on a **stand booked for that campaign** and accepted by the hypermarket (marketplace). In "Add promoter", "Use a planning" picks the offer; "Booked stand" lists the campaign's accepted stands still running: picking one keeps the days inside the booking and takes the store and stand name from it (the store fields are hidden, the pin comes with it when that store is on the map). The server checks the offer is the PM's own (404), the stand is that campaign's and accepted (404), the days are inside the booking and the store is the stand's (400). The link is kept on a replacement, a day swap and a split. Member cards say "Campaign: X" ("on its booked stand"). **For the campaign module** (`src/lib/teams/campaign-figures.ts`, next to Emna's `public.ts` with `promoterCount()`, left as she wrote it so her branch merges without conflict): `promoterCostsForCampaign(company, campaignId)` (per promoter: days worked so far and their cost in TND, from the hours that count and the offer pay: per hour, per day or once per mission) and `salesForCampaign(company, campaignId)` (units sold, shoppers, samples, reports, last day reported; units, the campaign module prices them). Empty for another brand's campaign. **Still to do with the others**: the recruitment module creates the missions of an accepted promoter through `assign()`, which now takes `offerId` (and `campaignSpaceId`): passing it there ties those missions to the campaign too; the campaign module binds `PromoterCosts` and `SalesReports` to these functions instead of its sample data | `src/models/TeamAssignment.ts` (`offerId`, `campaignId`, `campaignSpaceId`), `service.ts` (`missionLink`, `linkOf`, `listPlannings` with the stands), `swaps.ts`, `add-promoter-dialog.tsx`, `member-card.tsx`, `src/lib/teams/campaign-figures.ts` | E2e (`test/campaign-link.e2e.test.ts`): planning lists the booked stand, mission takes campaign, store and stand, refused outside the booking, in another store, without an offer, with another PM's offer or an unknown stand, kept on a replacement; costs per hour and per day with a PM correction, sales totals, nothing for another brand; browser at 390 px: offer then booked stand, store fields hidden, card says the campaign, axe |
| **Work days and staffing from a job offer**: a mission can work only some week days (`workDays`, e.g. Monday to Friday, as a job offer's `schedule.days`). The other days between its dates are days off everywhere: no check-in (409 `NOT_TODAY`), no absence to report, not on Today's missions, the alerts, the Hours tab, the reports, the summary or the Week planner, and a day all the store's missions take off is not a stand to cover. "Add promoter" has a 7-day picker (filled from "Use a planning"), "Edit" too before the mission starts (400 after); the first and last days are work days (400 otherwise); replacements, swaps and splits keep to work days. A mission still blocks all its dates for another mission. Member cards say "Works Mon to Fri", the promoter's coming mission "You work Mon to Fri". **For the recruitment module**: `staffFromOffer(pm, promoterId, offer)` (`src/lib/teams/staffing.ts`) makes an accepted promoter's missions: no day taken elsewhere or said off, the offer's days and hours, tied to the offer and its campaign, all or nothing. **For the campaign module**: `staffingForCampaign` (promoters needed against staffed). **Demo** (`npm run seed:team`): a demo brand's campaign "Délice tasting week" with two booked stands and the PM's Monday to Friday job offer; Sarah's mission belongs to it, Mehdi's works Monday to Friday on a booked stand; Karim can't work in 8 and 9 days; Amira's day swap to Karim waits for the PM. Fixed on the way: a long planning name widened "Add promoter" and pushed fields out of the sheet on desktop | `src/lib/teams/attendance.ts` (`WEEK_DAYS`, `isWorkDay`, `daysWithin`, `trimToWorkDays`), `service.ts`, `presence.ts`, `alerts.ts`, `map.ts`, `week.ts`, `inspections.ts`, `swaps.ts`, `staffing.ts`, `campaign-figures.ts`, `work-days-picker.tsx`, `format.ts` | Unit: week day names, work days in a period, narrowing, weekend not a gap, planner, days in words; e2e (`test/workdays.e2e.test.ts`): Monday to Friday mission, a day off refuses check-in and absence and stays out of Today and the hours, edit before start only, replacement from a Saturday, swap on a day off refused, staffing from an offer skips a mission elsewhere and a day off and follows the offer's days, all or nothing; browser: "Add promoter" with the picker, axe |

**Browser test of the module on a production build** (`test/browser/team-module.spec.ts`, run with `npm run test:offline`, phone size 390 px, service worker on): an axe scan (WCAG 2.1 AA) of every PM screen (Dashboard, Today's missions, My team, Week planner, Briefs, Reports, member page) and the promoter's (Missions, My reports), no page wider than the phone; the promoter checks in **without a network**, the page still opens, the check-in is kept and sent by itself when the network is back (with the phone's time, on site); a **stand photo** taken through "Take a photo", resized on the phone, sent and shown; the PM downloads **the hours CSV** and, offline, sees **the team copy** instead of a PM page. It found and fixed: the "Not checked in" day of the calendars was not readable enough (light text on a faded red; now red text on light red with a dashed edge, apart from "Absent").

Browser tests of the new features (dev server, `npx playwright test test/browser/team-hours.spec.ts test/browser/team-swaps.spec.ts`): hours fixed and approved, mission summary and PDF, days off, day swap from ask to approval, all at 390 px with axe. The production test also found that the mission summary's messages had replaced the "My team" summary line (`App.teams.summary`): fixed, they are under `App.teams.missionSummary`.

Not done yet: installed-PWA check on a real phone. The shared offline banner of the PWA ("Mode hors-ligne actif...", `src/components/pwa/offline-banner.tsx`, another module) is still French in the English area.

Implementation notes (Team map):
* MapLibre's worker imports a sibling file, which bundling breaks, so `maplibre-gl-worker.mjs` and `maplibre-gl-shared.mjs`
  are served as-is from `public/vendor/maplibre-gl-6.11.2/`; `src/components/teams/map/vendor.test.ts` fails if they no
  longer match the installed version (copy them again after an upgrade). The folder is excluded from ESLint.
* MapLibre's CSS is unlayered and beats Tailwind utilities, so the 44 px control sizes live in `map/store-map.css`.
* The model re-registers itself on every evaluation: with `next dev` hot reload, a cached model kept the old schema and
  silently dropped the new fields.
* Markers show "on duty" today and "working" on other days; "checked in" comes when check-ins are stored.
* Motion: the camera flights and the marker entrance are the page's orchestrated moment; with `prefers-reduced-motion` the camera jumps and the live dot does not pulse.
* Directions open Google Maps with the store's coordinates only; nothing about the team is sent.
* "3D photo": `GOOGLE_MAPS_API_KEY` is a browser key with the Map Tiles API enabled (billing account required), restricted
  by HTTP referrer. Without a card, `CESIUM_ION_TOKEN` (scope `assets:read`, limited to the Google Photorealistic 3D Tiles
  asset 2275207 and the app's URLs) gives the same tiles through Cesium ion; the line then ends with "via Cesium ion".
  Verified with a Cesium ion token: Tunis City and Monoprix Express La Marsa in photographic 3D, markers on the right
  buildings, credits shown. The root tileset is fetched once per activation and reused by deck.gl (root requests are what Google
  bills). Policies followed: content only displayed (never stored or cached by the app), attributions aggregated and
  sorted on one line, nothing covering them. Still to do for production: replace the "Google Maps" text with the official
  Google Maps logo (16 to 19 dp, labelled "Google Maps"), as the policies ask "whenever possible".
* On the 3D photo the chosen store's building is shown in a coral glass case (tinted walls and roof, corners, footprint,
  and a roof edge drawn over everything). Its street and roof heights are read on the photo itself (lines of sight
  around and inside the outline, `google-3d.ts`), and its marker stands on that roof. Markers there are avatars only, so
  they hide less of the street; the name stays in the list, the sheet and the marker label. Store flights step back on
  screens narrower than 720 px, so the whole building fits on a phone. Verified at 800 and 375 px on Géant Tunis City
  and Monoprix Express La Marsa. The case follows the OpenStreetMap outline, so a store whose outline covers only part
  of its block is highlighted on that part only.
* Phones and small tablets (touch or under 1024 px, or 4 GB of memory or less) get a lighter 3D photo: coarser far
  tiles, a 320 MB tile cache instead of 1 GB, and at most 1.5 device pixels. If the browser still takes the graphics
  context away, the map goes back to the drawn map with "3D photo stopped: this device ran out of graphics memory".
  The chosen store's heights are measured only close to it and no longer once two measurements agree.
* Tour: once the camera has arrived at a chosen store (in every map mode), it looks at the shop front for 1.5 s, then
  turns once around the building in 24 s and ends facing the shop front again. Any touch, click, wheel or key on the
  map, or the "Stop the tour" button, ends it (WCAG 2.2.2; focus then moves to the map); with reduced motion there is no
  tour. Verified at 1280 and 375 px on Géant Tunis City and Monoprix Express La Marsa: the building stays centred and
  its coral case shows during the turn, the button and a tap on the map stop it, and a simulated lost context falls
  back to the map with the message.
* The pin map needs a pointer (tap or click); the pin is optional and every other field works with the keyboard.

Throughout this document:

* **[Verified]** = observed in the repository, with the file that proves it.
* **[Proposal]** = a design suggestion for this module. Not implemented, not approved.
* **[Decision]** = needs approval from the professor before implementation (listed again in [section 12](#12-assumptions-and-decisions)).

**Two module-wide requirements** (set by the module owner):
1. **Everything in this module is in English**: screens, messages, page titles, routes it owns, docs.
2. **Mobile first**: ThirdEye is a PWA; every screen of this module must work on a phone, including the installed app.

---

## 1. Purpose, scope and responsibilities

### Purpose
Give the **Project Manager** the tools to lead a field team: know which Sales Promoters they supervise, where and when
those promoters work, whether they showed up, and how the team is performing, from a desktop or a phone.

### Team Leader = the existing `PROJECT_MANAGER` role
**[Verified]** The Team Leader responsibilities are already carried by the `PROJECT_MANAGER` role. No sixth actor and no new role are needed.

* `src/lib/auth/roles.ts` defines `PROJECT_MANAGER`; there is no `TEAM_LEADER` role.
* The sign-up card for this role (`messages/fr.json`, `Auth.register.roles.PROJECT_MANAGER.text`) says the PM
  *leads teams and campaigns*.
* The navigation already gives this role a **Teams** entry (`src/lib/nav.ts`, today `/app/equipes`).

### In scope (this module)
| Area | Description |
|---|---|
| Team overview | The Project Manager sees the Sales Promoters assigned to them |
| Assignments | Linking hired Sales Promoters to a Project Manager for a period, optionally for a campaign and a place |
| Coordination | Week planner, conflict detection, replacement of an unavailable promoter |
| Team map | Where the team works: a real 3D map of the stores, then a 3D plan of the store with each stand and its promoter ([6.4](#64-team-map-real-map-and-3d-stands-proposal)) |
| Monitoring | Team indicators on the Project Manager dashboard and the Project Manager view of reports |

### Out of scope (owned elsewhere, used as dependencies)
Authentication and account lifecycle, hiring and recruitment (HR Manager), campaigns and bookings (Brand / Company),
promotional spaces and stands (Retail Space Provider), the Sales Promoter's own mission and check-in screens,
the shared app shell. This module **reads** from these areas and never changes their rules.

---

## 2. The five actors and their relationships

**[Verified]** Actor to role mapping (`src/lib/auth/roles.ts`, `docs/AUTH.md`):

| Business actor | Role enum | Account creation | Notes |
|---|---|---|---|
| Retail Space Provider (e.g. Géant) | `HYPERMARKET` | Created by an Admin | Must change temporary password |
| Brand / Company (e.g. Ooredoo) | `COMPANY` | Self sign-up | Active immediately |
| **Project Manager (Team Leader)** | `PROJECT_MANAGER` | Self sign-up | **Applicant until hired by an HR Manager** |
| Sales Promoter | `SALES_PROMOTER` | Self sign-up | Applicant until hired by an HR Manager |
| HR Manager | `HR_MANAGER` | Created by an Admin | Hires and deactivates PM / SP |
| *(platform)* Admin | `ADMIN` | Seed script, then other Admins | Technical administrator, not a business actor |

```mermaid
flowchart LR
  HR[HR Manager] -- "hires (verified)" --> PM[Project Manager / Team Leader]
  HR -- "hires (verified)" --> SP[Sales Promoter]
  PM -- "supervises assigned promoters (proposal)" --> SP
  CO[Brand / Company] -- "works with (proposal, no link in data yet)" --> PM
  CO -- "runs campaigns (UI sample only)" --> CA[(Campaign)]
  RS[Retail Space Provider] -- "provides spaces (UI placeholder only)" --> ST[(Stand / space)]
  PM -- "coordinates operations of (proposal)" --> CA
  SP -- "works at (proposal)" --> ST
```

Only the two "hires" edges exist in code (`hiredAt` / `hiredBy` on `User`, `PATCH /api/users/:id/hire`).
Every other edge is a target relationship with no data model yet.

---

## 3. Repository analysis

### 3.1 What exists today for the Project Manager

**Backend [Verified]**

| Item | Where | What the PM can do |
|---|---|---|
| Account | `src/models/User.ts` | Fields: `name`, `email`, `role`, `isActive`, `hiredAt`, `hiredBy`, `phone`, `bio`, `skills` |
| Hiring gate | `src/lib/auth/principal.ts` (`isHired`), `src/lib/http/route.ts` | Unhired PM gets `403 NOT_HIRED` on every business route |
| Own profile | `GET /api/users/me`, `PATCH /api/users/me/profile` | Read own account; edit `name`, `phone`, `bio`, `skills` |
| Auth routes | `src/app/api/auth/*` | Log in, refresh, log out, change password |
| Listing users | `GET /api/users` | **Not allowed** (ADMIN and HR_MANAGER only) |

There is **no business API for the Project Manager**. `test/auth.e2e.test.ts` uses a `staffProbe` route "standing in for a future PM/SP business route".

**Frontend [Verified]** (`src/lib/nav.ts`, `docs/design/04-screens.md`)

| Nav entry | Route | Current state |
|---|---|---|
| Dashboard | `/app` → `src/components/app/dashboard.tsx` | Shared with COMPANY and HYPERMARKET. **Sample data** (`src/lib/sample.ts`): budget KPIs, spend chart, campaign table, "New campaign" button |
| Teams | `/app/equipes` | **"Coming soon"** screen (`src/app/(app)/app/[section]/page.tsx`). Only the PM has this entry |
| Missions | `/app/missions` | Shared with SALES_PROMOTER. **Sample** mission card with a client-side GPS check-in (`mission-check-in.tsx`). Store and slot are hard-coded; the check-in is **not stored** |
| Reports | `/app/rapports` | **"Coming soon"** screen. Shared with SALES_PROMOTER |

**Data models [Verified]**: only `User`, `Session`, `RateLimit` exist (`src/models/`). `src/lib/sample.ts` states that campaigns and
bookings have no backend yet.

### 3.2 PWA, mobile and language [Verified]

| Topic | Fact | Source |
|---|---|---|
| Installable PWA | Manifest with `display: standalone`, icons incl. maskable; guarded by `test/pwa.test.ts` | `src/app/manifest.ts` |
| Service worker | **Never caches `/api/*` or page HTML** (private per-user data); pages are network-first with an `/offline` fallback; only hashed static assets and icons are cached | `public/sw.js` |
| Phone layout | Below 1024 px: top bar + **bottom nav, max 5 items, icon and label**, safe-area insets; sidebar from 1024 px. The PM has 4 entries, so all fit | `src/components/app/app-shell.tsx` |
| Language | `next-intl` with a **single locale `fr`** and one catalogue `messages/fr.json`; `<html lang>` is `fr` | `src/i18n/request.ts`, `src/app/layout.tsx` |
| Copy rules | No em or en dashes and no empty strings in `messages/fr.json` | `test/copy.test.ts` |

Consequence for this module: its **data is never available offline** (by design of the service worker), and English
text comes from a second catalogue used only for the Project Manager, so other roles stay French (see [section 6.3](#63-english-ui)).

### 3.3 Classification

| Functionality | Classification | Evidence / comment |
|---|---|---|
| Role-based access (`route({ access })`, `requireRole`) | **Existing, reusable** | `src/lib/http/route.ts`, `src/lib/auth/server.ts` |
| Applicant gating (unhired PM/SP blocked) | **Existing, reusable** | Automatic for every new route without `allowRestricted` |
| Hired / applicant status of promoters | **Existing, reusable** | `User.hiredAt`; defines who can be assigned |
| Promoter profile (`skills`, `phone`, `bio`) | **Existing, reusable** | Useful to choose promoters for a team |
| Data scoping pattern (`scopeFor`, `$and`, 404 outside scope) | **Existing, reusable** | `src/lib/users/service.ts` |
| Audit log (`audit(...)`) | **Existing, reusable** | `src/lib/auth/audit.ts` |
| Validation (`z.strictObject`, `idParams`) | **Existing, reusable** | `src/lib/users/schemas.ts` |
| Client API helper with refresh handling (`api()`) | **Existing, reusable** | `src/lib/client/api.ts` |
| OpenAPI generation, route guard tests, e2e `Client` helper | **Existing, reusable** | `src/lib/openapi/*`, `test/routes.test.ts`, `test/helpers.ts` |
| App shell (responsive, bottom nav), PWA install and offline page | **Existing, reusable** | `app-shell.tsx`, `manifest.ts`, `public/sw.js` |
| UI kit | **Existing, reusable** | `PageHeader`, `Card`, `Badge`, `Button`, `Field`, `Input`, `PageSkeleton`, `MissionCard`, `CampaignCard` |
| PM dashboard | **Partial (UI only, sample data)** | Company-oriented KPIs, nothing team-related |
| PM missions view | **Partial (UI only, sample data)** | Same screen as the promoter; no PM-specific view |
| GPS check-in | **Partial (client only)** | Not persisted, so no attendance data exists |
| Modal / dialog component | **Missing** | No dialog in `src/components/ui/`; the native `<dialog>` element is enough |
| PM ↔ promoter assignment (team) | **Missing** | No model, no route |
| PM access to a list of hired promoters | **Missing** | `GET /api/users` is ADMIN/HR only |
| Campaigns, stands / spaces, bookings | **Missing (backend)** | UI placeholders and sample data only |
| Schedules / shifts | **Missing** | Only the hard-coded slot `09:00-13:00` |
| Attendance records | **Missing** | Check-in not stored |
| Reports and indicators | **Missing** | "Coming soon" |
| Organisation / tenant (`orgId`) | **Missing** | `docs/AUTH.md`: "No tenant/organisation field yet" |
| Who creates assignments, PM ↔ Company link, visible promoter data | **Requires approval** | See [section 12](#12-assumptions-and-decisions) |

---

## 4. Main workflows and business rules

### 4.1 Rules that already apply [Verified]
1. A Project Manager must be **hired by an HR Manager** before using any business feature (`403 NOT_HIRED`; pages redirect to `/profil`).
2. Only an HR Manager hires; there is no "un-hire", only deactivation (ADMIN or HR). Deactivation ends all sessions immediately.
3. Identity and scope always come from the session (`ctx.user`), never from the request body or URL.
4. One role per user.

### 4.2 Proposed rules for this module [Proposal]
| # | Rule |
|---|---|
| R1 | Only **active, hired** `SALES_PROMOTER` accounts can be assigned to a team |
| R2 | Only an **active, hired** `PROJECT_MANAGER` can lead a team |
| R3 | A Project Manager only sees **their own** assignments and promoters. Anything else returns 404 |
| R4 | An assignment has a start date and an end date; `end >= start` |
| R5 | A promoter cannot have **two overlapping assignments** that are not ended or cancelled (conflict) |
| R6 | When campaigns exist: the assignment period must fall inside the campaign dates |
| R7 | Ending or cancelling an assignment keeps it as history (no hard delete) |
| R8 | A replacement = end the current assignment + create a new one for another promoter, both audited |
| R9 | The module never hires, deactivates or edits promoter profiles (HR / the promoter keep these) |
| R10 | A promoter deactivated by HR is **shown as inactive** in the team (read from `User.isActive`); the module does not hook into HR's deactivation |

### 4.3 Workflows [Proposal]

**Build the team**
```mermaid
sequenceDiagram
  actor PM as Project Manager (hired)
  participant UI as /app/teams
  participant SVC as teams service
  participant API as /api/teams/*
  participant DB as MongoDB
  PM->>UI: Open "My team"
  UI->>SVC: listMyTeam(principal) (server component, no fetch)
  SVC->>DB: assignments where projectManagerId = principal.id
  SVC->>DB: promoters by id ($in, one query)
  SVC-->>UI: team members (name, skills, period, status)
  PM->>UI: "Add promoter"
  UI->>API: GET /api/teams/available-promoters
  API->>DB: hired, active SALES_PROMOTER without overlapping assignment
  PM->>UI: Pick promoter + dates
  UI->>API: POST /api/teams/assignments
  API->>API: check R1, R2, R4, R5
  API->>DB: insert assignment
  API-->>UI: 201 + audit "team.assigned"
  UI->>UI: router.refresh()
```

**Assignment status** is **computed from the dates**, not stored, except the two manual outcomes `endedAt` and `cancelledAt`.
No scheduled job is needed and the status can never be stale.

```mermaid
stateDiagram-v2
  [*] --> Planned: today < startsAt
  Planned --> Active: startsAt reached
  Active --> Finished: endsAt passed
  Active --> Ended: PM ends it early (endedAt)
  Planned --> Cancelled: PM cancels (cancelledAt)
  Finished --> [*]
  Ended --> [*]
  Cancelled --> [*]
```

The promoter's own state (inactive after HR deactivation, R10) is shown next to the assignment status; it is not an
assignment state.

**Replacement** (Sprint 3): the PM marks a promoter unavailable for a period, the system lists available hired promoters
(R1, R5), the PM picks one, the old assignment is ended and the new one created. HR is not bypassed:
only already-hired promoters can be chosen, and no account state changes.

---

## 5. Existing versus missing functionality (summary)

| Need of the Team Leader | Today | This module will |
|---|---|---|
| See my team | "Coming soon" | Build `/app/teams` on a new assignment model |
| Choose promoters | Not possible (no access to users) | Expose a **limited** list of hired promoters to PMs |
| See who works when | Hard-coded sample slot | Week planner built from assignment periods |
| Know where they work | Hard-coded sample | **Team map**: real 3D city map of the team's stores, then a 3D store plan with each stand and promoter; location stored on the assignment until real stands exist |
| Know if they showed up | Client-only check-in | Read attendance once check-ins are stored |
| Team indicators | Company sample KPIs | PM-specific dashboard cards and reports |

---

## 6. Screens, navigation, mobile and language [Proposal]

### 6.1 Screens
PM navigation (`src/lib/nav.ts`): **Teams** (`/app/teams`, the PM's home), **Team map** (`/app/map`), **Missions**, **Reports**. The Dashboard entry is
hidden for the PM until the PM dashboard of Sprint 4 exists: the shared dashboard only shows company sample data (budget,
ROI, "New campaign"), which is not the PM's job. Other roles' navigation is unchanged.

| Screen | Route | Phone (< 768 px) | Desktop (≥ 1024 px) | Sprint |
|---|---|---|---|---|
| My team | `/app/teams` | One column of member cards (initials avatar, name, skill chips, status badge) | Card grid or table, as the existing dashboard does | 2 |
| Add promoter | `<dialog>` on `/app/teams` | Full-screen sheet, large date inputs, sticky confirm button | Centered dialog | 2 |
| Week planner | `/app/teams?view=week` | One list per day ("Mon 13 Oct: Sarah, Ali") | Grid: one row per promoter, 7 day columns, bars for assignments | 3 |
| Team member | `/app/teams/[id]` | Stacked sections: current assignment, history, attendance | Two columns | 3 |
| Replace promoter | Action on the member screen | Full-screen sheet | Dialog | 3 |
| Team map | `/app/map` (nav entry "Team map") | 3D map, bottom sheet for the tapped store, Map / List switch | Map with the list of stores beside it | 3 (done) |
| Store plan 3D | `/app/map?store=…` (over the map) | Full-screen 3D plan, stands and avatars, list below | Plan beside the store list | 4 |
| PM dashboard | `/app` (PM variant) | 2 × 2 KPI tiles, then today's team | 4 KPI tiles, today's team, upcoming gaps | 4 |
| PM reports | `/app/rapports` (PM variant) | Summary first, table collapsed | Table with chart | 4 |
| PM missions | `/app/missions` (PM variant) | Today's team missions list | Same, wider | 4 (when missions exist) |

```mermaid
flowchart TD
  D["/app Dashboard (PM variant)"] --> T["/app/teams My team"]
  T --> A["Add promoter (dialog)"]
  T --> W["/app/teams?view=week Week planner"]
  T --> M["/app/teams/[id] Team member"]
  M --> R["Replace promoter"]
  T --> MAP["/app/map Team map (3D city)"]
  MAP --> SP["Store plan 3D (stands + promoters)"]
  SP --> M
  D --> RP["/app/rapports PM reports"]
  D --> MI["/app/missions PM view"]
```

States every screen must design: loading (`PageSkeleton` under `<Suspense>`), empty (one clear call to action),
error (focusable error summary, as in the sign-up form), and inactive promoter (icon + text, not colour only).

### 6.2 Mobile and PWA requirements
1. **Phone first**: designed at 375 px, then tablet and desktop; no horizontal scroll at any width.
2. **Touch**: every control at least 44 × 44 px; primary actions reachable with the thumb (sticky at the bottom of sheets).
3. **Bottom nav and safe areas**: content stays clear of the fixed bottom nav (the shell's `pb-28`) and of `env(safe-area-inset-*)` in the installed app.
4. **Native inputs** for dates (`type="date"`) so phones show their own pickers; `inputMode` set where useful.
5. **Online only, by design**: no team data in the service worker or in `localStorage` (the service worker never caches `/api/*` or page HTML). Offline, the existing `/offline` page is shown.
6. **Weak network**: server-rendered pages (data already in the HTML), small payloads (projection of the displayed fields only), buttons disabled with a visible pending state during writes so a slow request is never sent twice.
7. **Tested on a phone**: 375 px and 390 px in the browser, and once in the installed app (standalone mode).

### 6.3 English UI
**Decided (D5):** everything a signed-in Project Manager sees in the app is English; every other role keeps the French UI.
* `messages/en.json` holds the English text of the shared namespaces the PM can reach (`Common`, `Brand`, `App`) plus the
  module's own `App.teams.*`. `messages/fr.json` is unchanged from `main`.
* `src/i18n/locale.ts` (`localeFor(role)`) returns `en` for `PROJECT_MANAGER`, `fr` otherwise. `src/i18n/request.ts` now
  honours an explicit locale; calls without one stay French, so other pages and the static landing page are unaffected.
* The app layout wraps the PM's shell in an English `NextIntlClientProvider` and `lang="en"` (screen readers switch voice).
  Server pages the PM can open (Teams, Missions, "Coming soon") pass `localeFor(user.role)` to `getTranslations`.
* Dates use `en-GB` ("Thu 15 Oct", 24-hour times); the check-in time and distance follow the locale.
* `src/i18n/messages.test.ts` fails if a French key has no English translation or a different placeholder.
* **Known limits**: the root skip link ("Aller au contenu", only visible on keyboard focus) and `<html lang>` come from the
  root layout, which cannot know the user without making every page dynamic; login, sign-up and the applicant `/profil`
  page belong to authentication and stay French. Sample data on the Missions screen (store name) is unchanged.
* The copy test still applies: no em or en dashes, no empty strings.

### 6.4 Team map: real map and 3D stands [Proposal]
The most visual screen of the module: the PM sees **where** the team works, on a real map, with stands in 3D.

**Two levels**
```mermaid
flowchart LR
  C["City view<br/>real map, tilted, 3D buildings<br/>team stores raised in 3D<br/>badge: promoters on site / expected"] -- "tap a store<br/>camera flies in" --> S["Store view<br/>3D plan of the store<br/>aisles as blocks, stands in coral<br/>promoter avatar on each stand"]
  S -- "tap an avatar" --> P["Team member<br/>/app/teams/[id]"]
  C -. "Map / List switch" .-> L["Accessible list<br/>stores, stands, promoters"]
```

1. **City view (Sprint 3).** A real map of Tunis, tilted, with buildings in relief. Each store where the team works today is
   raised in 3D with a badge: number of promoters, green when they checked in, grey otherwise (icon + text, never colour
   alone). Tapping a store flies the camera to it and opens a bottom sheet with its stands and promoters.
2. **Store view (Sprint 4).** A real map shows the building from outside, not the aisles, so the inside is a **3D
   isometric plan**: aisles as blocks, stands as coral blocks, each promoter shown as a round avatar (initials, same style
   as the member cards) standing on their stand. The landing page's hypermarket plan (`src/components/landing/space-map.tsx`)
   gives the visual language.

**Technology**
| Need | Choice | Why |
|---|---|---|
| Real map in 3D | **MapLibre GL JS** with **OpenFreeMap** vector tiles | Open source, free, no API key or card; buildings in 3D, tilt and rotate; OpenStreetMap covers Tunisia well |
| 3D stores and stands on the map | MapLibre `fill-extrusion` layers | Real 3D, light on phones, no extra library |
| Promoters | **Round avatar markers** above the stands | Readable, fast, focusable, work with screen readers |
| 3D store plan | **MapLibre `fill-extrusion`** inside the real building (three.js was the first idea, see D10) | Same map and camera, no extra library, the store stays where it really is |
| 3D promoter figures | Optional, low-poly models at close zoom only | Heavy on battery and less readable than avatars; a bonus, not the base (D12) |

**Rules**
* **Lazy loaded**: the map and 3D libraries are imported only on `/app/map` and in the pin map of "Add promoter" (client components, dynamic import), never in the rest of the app.
* **Map / List switch** always visible; the list is the accessible equivalent (stores, stands, promoters, check-in state).
  If WebGL is unavailable or the tiles do not load, the list is shown with a short message.
* **Motion**: camera flights and avatar entrance are the page's one orchestrated moment; with `prefers-reduced-motion` the camera jumps without animation.
* **Theme**: a light and a dark map style tuned to the petrol tokens; stands use the coral accent (the one `pop` of the view).
* **Online only**: tiles are cross-origin, so the service worker never caches them (`public/sw.js` ignores other origins) [Verified]; offline, the list explains that the map needs a connection.
* **Provider swappable**: the style URL lives in one constant, so OpenFreeMap can be replaced (MapTiler, self-hosted Protomaps) without code changes elsewhere.

**Data needed**
* **Done (Sprint 3):** an assignment has a **`location`** (latitude, longitude) and a **`storeName`** besides the free-text `place`:
  in the "Add promoter" sheet the PM taps the map to drop the stand's pin (D11). Assignments with the same store are grouped on the map.
* **Done (Sprint 4):** **`floorSpot`** (x across the store as you walk in, y from the shop front to the back, 0 to 1), set by placing the stand on the 3D plan; shared by every current assignment on the same stand.
* When real stands exist in the backend, these fields are replaced by a stand reference (D8).

**Privacy**: the map shows **stands**, never people moving. No live GPS tracking of promoters: only "checked in at 09:12" once
check-ins are stored. Tile requests reveal the viewed area to the tile provider; no personal data is sent with them.

---

## 7. Permissions, data access and isolation

### 7.1 Proposed API surface [Proposal]
All routes are created with `route()`, are **not** `allowRestricted` (so unhired PMs get `NOT_HIRED`), use `z.strictObject` bodies and `idParams`.
**Pages read through the service directly** (server components, as `docs/AUTH.md` recommends); the `GET` routes are thin
wrappers over the same service functions, for the API docs, tests and future clients. Writes go through the routes
from client components with the existing `api()` helper, followed by `router.refresh()`.

| Method & path | Access | Purpose |
|---|---|---|
| `GET /api/teams/me` | `PROJECT_MANAGER` | The caller's team (planned, active and recent assignments) |
| `GET /api/teams/available-promoters` | `PROJECT_MANAGER` | Hired, active promoters without a conflict for the given dates. **Limited fields** |
| `POST /api/teams/assignments` | `PROJECT_MANAGER` *(see D1)* | Assign a promoter to the caller's team |
| `PATCH /api/teams/assignments/:id/end` | `PROJECT_MANAGER` | End (if active) or cancel (if planned) one of the caller's assignments |
| `POST /api/teams/assignments/:id/replace` | `PROJECT_MANAGER` | Another hired promoter takes the rest of the period from `from` (default today); the original stops the day before or is cancelled. New row first, removed again if the original can't be changed. Audits `team.assigned` and `team.replaced` |
| `POST /api/teams/assignments` (extended) | `PROJECT_MANAGER` | Sprint 3: optional `storeName` and `location` `{ lat, lng }` (validated ranges) for the Team map |
| `PATCH /api/teams/assignments/:id` | `PROJECT_MANAGER` | Change an assignment of the caller's team: days (first day only before it starts, never in the past, no overlap: 409 `ASSIGNMENT_CONFLICT`) and stand in the same store (takes that stand's spot); audits `team.assignment_changed` |
| `PATCH /api/teams/assignments/:id/spot` | `PROJECT_MANAGER` | Sprint 4 (done): set or clear `floorSpot` for the stand (every current assignment of the caller on the same store, pin and place); audits `team.stand_placed` |
| `GET /api/teams/me/indicators` | `PROJECT_MANAGER` | Sprint 4: dashboard numbers |
| `GET /api/teams/inspections` | `PROJECT_MANAGER` | Sprint 4 (done): the caller's store inspections of the last 60 days, for Reports |
| `POST /api/teams/inspections` | `PROJECT_MANAGER` | Sprint 4 (done): save today's inspection of one of the caller's stores (one per store and day); audits `team.inspection_saved` |
| `GET /api/stores`, `POST /api/stores` | `PROJECT_MANAGER` | The shared store catalog (every PM sees it); add a real store found on the map (409 `STORE_EXISTS`); audits `store.created` |
| `GET /api/stores/search` | `PROJECT_MANAGER` | Real stores by name from OpenStreetMap (Nominatim), 20 a minute per IP; 502 `SEARCH_UNAVAILABLE` |
| `DELETE /api/stores/:id` | `PROJECT_MANAGER` | Only who added the store (404 otherwise); removes its scan file and stand logos; audits `store.deleted` |
| `GET/PATCH/DELETE /api/stores/:id/scan` | `PROJECT_MANAGER` | Upload mode (`blob` or `local`, 503 without storage), attach an uploaded scan (only this store's folder), remove it (uploader or store creator) |
| `POST /api/stores/:id/scan/token` | `PROJECT_MANAGER` | Vercel Blob client-upload token for one scan file (.spz/.ply/.splat/.ksplat/.glb, 300 MB) or one stand logo (`logo-*.png/.jpg/.webp`, 2 MB) |
| `PATCH /api/stores/:id/scan/settings` | `PROJECT_MANAGER` | The scan's alignment and the stands' spots inside it, shared by every PM |
| `POST /api/stores/:id/stands` | `PROJECT_MANAGER` | Add a stand from a model (counter, island, totem, endcap, popup, telecom) with name, slogan and two colours; 409 `STAND_EXISTS` for a name already there (any spelling); audits `store.stand_added` |
| `PATCH/DELETE /api/stores/:id/stands/:standId` | `PROJECT_MANAGER` | Customize a stand (name, its scan spot follows; model, slogan, colours, logo from this store's folder, plan spot) or remove it (its logo and scan spot go too); audits `store.stand_updated` / `store.stand_removed` |
| `PUT/GET /api/stores/:id/scan/file/:name` | `PROJECT_MANAGER` | Development only (no Blob token): keep and serve scans and stand logos on the local disk; hidden from the API docs |

### 7.2 Scope rule [Proposal]
Same pattern as `scopeFor` in `src/lib/users/service.ts`:

```ts
// src/lib/teams/service.ts (proposal)
const scope = (pm: Principal) => ({ projectManagerId: pm.id });
const row = await TeamAssignment.findOne({ $and: [{ _id: id }, scope(pm)] }).lean();
if (!row) throw new HttpError(404); // never 403: do not reveal it exists
```

* `projectManagerId` is **always** taken from `ctx.user.id`, never from the body.
* User filters are combined with `$and`, never spread.
* Responses go through a mapper (like `toPublicUser`), never a raw document.

### 7.3 Data model and performance [Proposal]
```ts
TeamAssignment {
  projectManagerId: ObjectId   // from the principal
  promoterId: ObjectId         // hired, active SALES_PROMOTER
  startsAt: Date, endsAt: Date
  place?: string               // free text until stands exist
  storeName?: string           // Sprint 3, groups assignments on the Team map
  location?: { lat: number, lng: number }   // Sprint 3, the stand's pin on the real map
  floorSpot?: { x: number, y: number }      // Sprint 4, position on the 3D store plan (0 to 1)
  campaignId?: ObjectId        // optional, when campaigns exist
  endedAt?: Date, cancelledAt?: Date
  createdBy: ObjectId, timestamps
}
```
* **Indexes**: `{ projectManagerId: 1, startsAt: -1 }` (team list) and `{ promoterId: 1, startsAt: 1 }` (conflicts).
* **Conflict check in one query**: `{ promoterId, endedAt: null, cancelledAt: null, startsAt: { $lte: newEnd }, endsAt: { $gte: newStart } }`.
* **No N+1**: one query for assignments, one `User.find({ _id: { $in: ids } })` for names and skills.
* `.lean()` and a projection of the displayed fields only.
* Never `use cache` on team data (it depends on the signed-in user).

### 7.4 Multi-tenant isolation
**[Verified]** There is no tenant or organisation field today. `docs/AUTH.md` (layer 3) describes the future plan: a required
`orgId` on `User`, on every tenant-owned collection and on `Principal`, filtered in every query.

**[Proposal]** Until `orgId` exists, isolation in this module is **per Project Manager** (`projectManagerId`). An `orgId` field can
later be added to the model and to the scope without changing the API.

---

## 8. Dependencies

| Dependency | Status today | How this module uses it | If not ready |
|---|---|---|---|
| Authentication and roles | Done | `route()`, `requireRole`, `Principal` | n/a |
| HR hiring (`hiredAt`) | Done | Eligibility of promoters (R1) and PM (R2) | n/a |
| Promoter profile (`skills`) | Done | Choosing promoters | n/a |
| App shell, PWA, offline page | Done | Navigation, install, offline fallback | n/a |
| Campaigns | Sample UI only | Optional `campaignId`, date rule R6 | Field left empty, R6 not enforced |
| Stands / spaces | Placeholder UI only | Optional stand reference | Free-text `place` |
| Schedules / missions | Sample UI only | Reuse slots instead of plain dates | Assignment dates only |
| Attendance (check-in) | Not stored | Monitoring indicators (Sprint 4) | Indicators limited to assignments |
| Organisation / tenant | Missing | Future `orgId` scope | Per-PM isolation |
| MapLibre GL JS (new npm package) | Not installed | Real 3D map | List view only |
| OpenFreeMap tiles (external service, no key) | n/a | Map background and 3D buildings | Swap the style URL to another provider |
| three.js + React Three Fiber (new npm packages, Sprint 4) | Not installed | 3D store plan | 2D plan or list |

---

## 9. Acceptance criteria (module level)

1. A hired PM opening `/app/teams` sees only their own team members; an empty team shows a clear empty state.
2. An unhired PM gets `403 NOT_HIRED` on every `/api/teams/*` route and is redirected to `/profil` from the pages.
3. COMPANY, HYPERMARKET, HR_MANAGER, SALES_PROMOTER and ADMIN get `403` on `/api/teams/*` and `404` on PM-only pages.
4. PM A requesting PM B's assignment by id gets `404`.
5. Only hired, active Sales Promoters can be assigned; anything else is `400` or `404`, with no change in the database.
6. Overlapping assignments for the same promoter are refused with `409` and a message naming the conflicting dates.
7. Unknown body fields (`projectManagerId`, `role`, ...) are refused with `400`.
8. Every assignment change writes an audit line (`team.assigned`, `team.ended`, `team.cancelled`, `team.replaced`) with ids only.
9. Every new route appears in `/api/docs` with its access rule.
10. **All text of the module's screens is English**, comes from `App.teams.*`, and the page root has `lang="en"`.
11. **Every module screen works at 375 px** (no horizontal scroll, 44 px targets, nothing hidden behind the bottom nav) and in the installed PWA.
12. **Team map**: on a mid-range phone the city view opens in under 3 s on 4G, stays smooth while panning, shows only the caller's team, and every store and promoter on it is also reachable from the Map / List switch.
13. `npm run lint && npm run typecheck && npm test && npm run test:e2e` pass; no existing test is changed to make it pass.

---

## 10. Testing, security and privacy

### Testing
* **Unit** (`npm test`): validation schemas, overlap detection, status computed from dates. `test/routes.test.ts` must still pass
  (every route made with `route()` and listed in `src/lib/openapi/registry.ts`); `test/copy.test.ts` must still pass.
* **E2E** (`npm run test:e2e`, new file `test/teams.e2e.test.ts`): for every route, an allowed role (hired PM),
  a forbidden role, **an unhired PM** (`NOT_HIRED`), cross-PM access (`404`), mass assignment (`400`), malformed id (`400`).
* **Mobile**: browser at 375 px and 390 px, light and dark; one pass in the installed app (standalone); keyboard-only pass on desktop.
* **Accessibility**: axe-core on every new screen, light and dark, as done in `docs/design/04-screens.md`.
* **Team map**: unit tests for grouping assignments by store and for `location` / `floorSpot` validation; e2e for the new body fields; manual check on a phone (frame rate while panning, WebGL off, offline, reduced motion).

### Security
* No new role, no change to `roles.ts`, auth, or `allowRestricted` on business routes.
* Scope in the query, `$and` combination, 404 outside scope.
* `z.strictObject` on every body; `idParams` on every id.
* Audit every privileged action; never log passwords, tokens or hashes.

### Privacy
* `available-promoters` returns the **minimum**: id, name, skills. No email, no phone **[D4]**.
* A team member's phone number is shown only to their own PM, only while the assignment is active **[D4]**.
* Nothing from this module is stored on the device (no service worker cache, no `localStorage`), so a shared phone keeps no team data after logout.
* Location data (check-in) is shown only as "on site / not on site + time", not raw coordinates, unless approved.
* The Team map shows stand locations only; promoters are never tracked live.

---

## 11. Demo data [Proposal]
A dev-only script (`npm run seed:team`, `scripts/seed-team.ts`, same build style as `scripts/seed.ts`) creates six hired
Sales Promoters with skills and a two-week team for the PM named in `SEED_TEAM_PM_EMAIL`, so the screens are never empty in
a demo. If that PM does not exist it is created (hired) with `SEED_TEAM_PM_PASSWORD`; an applicant PM is hired. It refuses
to run with `NODE_ENV=production` and touches no other account.

---

## 12. Assumptions and decisions

| Id | Question | Status / recommendation |
|---|---|---|
| D1 | **Who creates an assignment?** (a) the PM picks from hired promoters, (b) HR assigns, (c) Admin | Open. Recommend (a): HR keeps hiring, the PM organises the hired team |
| D2 | **How is a PM linked to a Company?** No data link exists | Open. Recommend: through the campaign on the assignment, once campaigns exist |
| D3 | **Can one promoter belong to several PMs** at different times? | Open. Recommend yes, if periods do not overlap (R5) |
| D4 | **Which promoter data may a PM see?** | Open. Recommend pool: name + skills; own team: + phone while assigned |
| D5 | **UI language of the module** | **Decided: English** for the whole PM area (module owner). Implemented as in [6.3](#63-english-ui) |
| D6 | **PM dashboard variant.** `/app` and `Dashboard` are shared with COMPANY / HYPERMARKET | Applied: a separate `PmDashboard` selected by role; `/app` is the PM's home |
| D7 | **PM view of shared pages** `/app/missions` and `/app/rapports` | Applied: PM components selected by role (Today's missions, attendance report) |
| D8 | **Campaign / stand / attendance data** are not available yet | Attendance: no other module stored check-ins, and the promoter's missions belong to this module (module owner), so the module stores them (`TeamCheckIn`, distance only). Campaigns: reused read-only through the PM's job offers (dates, hours, campaign name) |
| D9 | **Rename the PM-only route** `/app/equipes` → `/app/teams` (one line in `src/lib/nav.ts`) | Applied with the first milestone; can be reverted in one line |
| D10 | **Add the map stack**: MapLibre GL JS + OpenFreeMap tiles (Sprint 3), three.js + React Three Fiber (Sprint 4) | MapLibre + OpenFreeMap applied (module owner). Store plan (S4-6, S4-7) built with MapLibre `fill-extrusion`. three.js + React Three Fiber + drei applied for the walk-through inside the store (eye height, guided round), loaded only when the PM walks in |
| D11 | **Where stand locations come from** until real stands exist | Applied: the PM drops a pin when adding a promoter; replaced by the stand reference later |
| D12 | **Promoters in 3D**: avatar markers or 3D figures | Applied: animated 3D promoters in the walk-through (team outfit, neutral face, head turn, wave), built from simple shapes with name tags as real buttons; the map and the plan keep the round avatars |

**Assumptions**
* A sprint is about one week of one developer (estimates in SPRINT_PLAN.md are in person-days).
* MongoDB through Mongoose, as in the rest of the project; no new infrastructure. The only new libraries are the map stack of D10.
* Next.js 16 conventions apply: read `node_modules/next/dist/docs/` before writing pages; per-user pages use
  `export const instant = false`, `<Suspense>` and `requireRole([Role.PROJECT_MANAGER])`.

---

## 13. Smallest useful first milestone

**"My team" on phone and desktop, Sprint 2:**
1. `TeamAssignment` model with the indexes of [7.3](#73-data-model-and-performance-proposal).
2. `listMyTeam` read directly by the page; `GET /api/teams/me`, `GET /api/teams/available-promoters`, `POST /api/teams/assignments` with rules R1 to R5.
3. `/app/teams` (English, mobile first) replaces the "Coming soon" screen for the PM, with the add-promoter dialog.
4. Demo data script and e2e tests as in [section 10](#10-testing-security-and-privacy).

It depends only on what already exists (auth, roles, HR hiring, app shell) and makes the Teams entry real.

---

## 14. Planned file map [Proposal]

| File | Purpose |
|---|---|
| `src/models/TeamAssignment.ts` | Assignment model, indexes and public mapper |
| `src/lib/teams/schemas.ts` | zod bodies, queries and response shapes |
| `src/lib/teams/service.ts` | Scope rule, rules R1 to R10, computed status, audit calls |
| `src/app/api/teams/**/route.ts` | Routes listed in [7.1](#71-proposed-api-surface-proposal) |
| `src/app/(app)/app/teams/page.tsx`, `teams/[id]/page.tsx` | Module pages (English, `lang="en"`) |
| `src/components/teams/*` | Member card, team list, week planner, add-promoter dialog |
| `src/app/(app)/app/map/page.tsx`, `src/components/teams/map/*` | Team map: MapLibre city view (`store-map.tsx`), list and badges (`store-list.tsx`), layout and phone sheet (`team-map-view.tsx`), pin picker (`pin-map.tsx`), shared setup (`maplibre.ts`); 3D store plan (Sprint 4) |
| `public/vendor/maplibre-gl-<version>/` | MapLibre worker files served as-is |
| `src/lib/teams/map.ts` | Grouping of assignments by store, map style constant |
| `test/teams.e2e.test.ts` | E2E tests of the module |
| `scripts/seed-team.ts` | Dev-only demo data |
| **Shared files, small additions** | `src/lib/openapi/registry.ts` (new routes), `src/lib/nav.ts` (PM entries and home, D9), `src/i18n/request.ts` (explicit locale), `src/app/(app)/app/layout.tsx` (English provider for the PM), `missions/page.tsx` and `[section]/page.tsx` (locale by role), `page-skeleton.tsx` (label prop), `mission-check-in.tsx` (time format by locale), `package.json` (`seed:team`, `maplibre-gl`), `.env.example` (`SEED_TEAM_PM_*`), `eslint.config.mjs` (ignore `public/vendor`). Other roles render exactly as before |
