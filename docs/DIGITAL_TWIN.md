# Digital twin implementation

## Audit and reuse

Next.js 16.4 App Router, React 19, Mongoose 9, React Three Fiber 9 / Three.js 0.186 and drei are already installed. Reuse the existing renderer, controls, floor materials, stand models, authentication wrapper, offer services, booking state machine and day locks. Preserve the existing uncommitted camera/reservation changes.

`Store.floorPlan` is a single mixed document: it cannot isolate draft edits from publication. `PromotionSpace` holds the commercial identity; reservations and offers refer to it. Existing sketch estimation creates templates from image dimensions; it does not inspect blueprint pixels and must not be advertised as extraction.

## Architecture

Add one owner-scoped StoreLayout per store, with revision-controlled draft and published snapshots. Geometry uses metres, X to the right and Z down the 2D plan; height uses Y. Objects have stable IDs, typed dimensions, rotation in radians, provenance, visibility, locking and optional linkedSpaceId. Keep bookings, prices and space records separate. The legacy floorPlan is imported as an editable initial scene, not automatically published.

Owner API: GET/PUT/POST /api/stores/mine/layout (read/save/publish). PUT uses a revision compare-and-swap to prevent overwriting another tab. Publication checks confirmed scale, geometry, owned space links and protected reservations. Company API exposes only a published snapshot, strips private blueprint metadata and owner-only objects, and returns bookable offers from the existing collections. Availability always comes from the booking calendar; final booking decisions remain server-side.

## Incremental delivery

1. Canonical geometry, undo/redo, persistence and publication safety.
2. Owner 2D/3D editor, object library, calibrated blueprint underlay and manual tracing.
3. Company exploration with date-aware availability and existing booking API.
4. Geometry, isolation, publication and booking tests; ordinary-device browser checks.

## Constraints

A raster image is an underlay for manual tracing, not a source of confirmed detected architecture. Vector lines are proposals until confirmed. Basic collision checks are spatial warnings, not fire-safety certification. Existing legacy plans remain accessible to owners; publishing is explicit. No migration or automatic publication of existing store data.

Test databases must be dedicated databases; never use the development database for tests. The existing E2E default remains Docker port 27018. A separate explicit local test setup may use port 27017 only with a database name ending in `_test` and documentation.

## Delivered interface

- Owner: `/app/espaces` now embeds the canonical editor in its studio tab; `/app/espaces/atelier` opens the same editor as a dedicated workspace. The previous template-estimation studio is no longer the default live interface. Library placement and drag/drop, wall/rectangle drawing, polygon floor regions, multi-selection, coordinate/dimension/rotation properties, material presets, locking, visibility, wall alignment, grid snapping, undo/redo and keyboard movement. Alt-drag pans the 2D view; zoom buttons and camera presets/reset/focus cover navigation. Editing takes place in 2D; 3D navigation does not move objects accidentally.
- A canonical scene drives 2D, 3D and split views. Procedural wall segments leave aligned entrances open and retain lintels. Shelves and kiosks are lightweight procedural assets; repeated shelf products use instancing. Other equipment uses simplified dimensional proxies.
- Link an existing commercial space or create a real space from an unlinked stand footprint. New records start with Animation and two promoters; edit their full commercial details and publish rental offers in the existing space-management screen. Linking adjusts the footprint to the recorded area; publication checks that drawn and commercial areas agree within 1% (minimum tolerance 0.05 m²).
- Company: `/app/explorer`, available in company navigation. Choose a store and dates, inspect published geometry and bookable offers, review activity/equipment/capacity/restrictions, and submit through `POST /api/bookings`. Confirmed dates come from the existing calendar. A company's own pending requests are distinguished; other companies' private negotiations are never returned to this view. The backend remains authoritative for conflicts.
- Server saves are explicit and revision checked. Local recovery is autosaved after 600 ms; restoration is offered only for the same server revision. A different tab's newer revision is never silently replaced. Publish is explicit and keeps a separate snapshot. Existing spaces with pending, negotiating or confirmed future bookings cannot be moved/resized/hidden/deleted by publication. The current UI resolves this by restoring compatible geometry or resolving the relevant bookings before republishing; it does not offer a reservation-migration wizard.
- Unpublished geometry is also removed from store listing/offer payloads and the legacy public-plan endpoint. Private blueprint data and owner-only objects are stripped from published responses.

## Import contract

Images: PNG/JPEG/WEBP up to 3 MB, validated by decoded signature server-side. Retain the original private image, overlay at calibrated floor dimensions, and trace manually. Raster architecture is not automatically detected.

PDF: up to 3 MB. Select a page before import. PDF.js renders it locally into an inert image; retain the source PDF and page number privately. Both vector and scanned PDF pages can be traced. PDF vector geometry, text annotations and departments are not automatically extracted. Encrypted/unsupported PDFs produce an error, not a fabricated layout.

SVG: inert XML parsing, explicit viewBox, simple lines and rectangles only. Scripts, external references, embedded images, animation and transforms are rejected. Lines propose walls and rectangles propose floor zones; every proposal requires user confirmation. A generated preview and the original SVG are retained privately for reprocessing. Curves, text, styles and nested transforms are not interpreted as architecture.

The store origin is the centre of the floor. X increases right, Z increases down the 2D view, and Y is height. Internal units are metres. Floor elevation is retained as floor metadata; the selected-floor viewport uses local coordinates with its floor at Y=0. Calibrate using measured width/depth or two selected points and a known distance. Confirm the dimensions and orientation before publication. No native DWG/DXF import, AI inference or survey-grade accuracy is claimed.

## Developer checks

Use npm 11. `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`, and `npm run test:browser`.

API E2E defaults remain `.env.test` on Docker port 27018. For an explicitly configured local test database, place `MONGODB_URI=mongodb://127.0.0.1:27017/thirdeye_test` in ignored `.env.test.local`. The runner rejects names not ending in `_test`. Tests delete their fixtures in that database.

Browser tests use installed Chrome, port 3100 and a separate hardcoded `thirdeye_browser_test` database. `scripts/browser-server.mjs` prepares ignored `.browser-app` with test configuration and starts an isolated server. Stop any unrelated server on port 3100 first. Browser tests create/delete fixtures only in this browser-test database; they never log into the development database. Artifacts go to ignored `test-results`.

New routes are guarded, documented in the OpenAPI registry and covered for role restrictions, applicants, cross-store links, revision conflicts and publication. Unit tests cover serialization, transforms, polygon validation, calibration, history, openings, alignment and privacy. API integration tests cover actual database saves, publication isolation, protected reservations, offer duration validation and booking conflicts. Browser tests cover publish/reopen/reserve, SVG rejection/review, real PDF rasterization, commercial record creation, polygon undo/redo and a 390 px viewer.

## Remaining limits

Single floor and the existing one-store-per-owner relationship. The model is intentionally bounded to 1,000 objects. Equipment is dimensionally editable but not a detailed product-model catalogue. There is no automated architectural recognition for raster/PDF plans, arbitrary SVG/DXF/DWG conversion, multi-floor navigation, collaborative live editing, snapshot history browser, or commercial reservation migration wizard. Local autosave is recovery, not automatic server publication. Display units can be metres, centimetres or feet; persisted coordinates remain metres. The editor is desktop oriented, with responsive viewing and numeric/keyboard alternatives.

Collision warnings use conservative rotated footprints and are not a fire-safety certification. The current check does not establish legal egress widths or obstacle-free first-person navigation. Large-store GPU frame rate and physical mobile devices still require profiling; the phone check uses Chrome's 390 px viewport. The existing standalone walkthrough is preserved in the team module, not duplicated in this editor.

The installed Next.js version emitted a security-upgrade advisory during verification. Dependency upgrades were not mixed into this feature. Review that advisory before treating this branch as production ready.

## Verification record (24 October 2026)

- ESLint and Next type generation / TypeScript: passed.
- Unit tests: 220 passed, one existing skipped test.
- Database integration: 64 passed in four suites, including the new layout suite and the repaired existing double-booking fixture.
- Chrome browser checks: five passed, including the main Spaces entry, dedicated editor, publish/reopen/book, SVG validation, PDF import, real space creation, polygon undo/redo, unit display and mobile viewing. Screenshots were visually reviewed.
- Production: `npm run build -- --webpack` passed, including static-page generation and standalone tracing. Default Turbopack build could not bind its internal CSS-worker port in this execution environment; the initial sandboxed attempt also could not download Google Fonts. Do not report the default Turbopack build as verified.
- The host ran out of disk during initial verification and stopped MongoDB. Disposable npm download cache and the generated production-build cache were cleared; MongoDB was restarted using the existing macOS service. No development database records were deleted. Subsequent test runs used only the dedicated test databases.
- No commit or deployment was performed. The original uncommitted 3D/reservation work is preserved and included in the working tree.

### Store models after integrating the map catalog

The owner-managed marketplace uses `Store` (`stores` collection), including its GeoJSON location, structured address and digital twin. The shared PM map catalog uses `CatalogStore` (`catalogstores` collection), with latitude/longitude, scans and stand templates. These are separate records with separate identifiers; no automatic data migration or linking is performed.

`GET /api/stores` remains the public marketplace listing. `GET /api/stores/catalog` is restricted to hired project managers. `POST /api/stores` and the scan/stand endpoints operate on the PM catalog.

## Offline plans and drafts

Company exploration offers **Disponible hors ligne**. This explicitly stores a published 2D plan and linked space details in IndexedDB, excluding private blueprint metadata, owner-only geometry, prices and booking data. `/offline/plans` lists downloaded copies with timestamps and removal controls. The service worker precaches this data-free viewer and its scripts; failed navigation to the explorer or owner editor opens it. The generic offline page also links to the saved plans.

The owner's editor autosaves its draft, commercial-space references and base revision to the same account-scoped device storage. A saved draft can be reopened and edited in 2D after a full offline reload. **Synchroniser** requires a live matching account and checks the latest server revision; the existing server-side revision compare-and-swap remains authoritative. Conflicts preserve the local draft and offer JSON export and an explicit confirmed replacement with the server version. Bookings, commercial-space creation and publication remain online. No writes are sent automatically on reconnect.

Downloaded data is local to this browser/device. The account identifier is a storage partition, never authorization: API identity and permissions always come from the server session. Logout and account switching clear saved plans and legacy local recovery entries. An expired session requires sign-in before synchronization. Device storage can be denied or evicted; the UI reports storage failures. Export important drafts before removing or replacing their local copy.

Phone layouts collapse tools and properties behind labeled buttons, keep the plan first and bound viewer height to the viewport. Offline geometry uses the shared 2D drawing; the network-dependent 3D and import tools are not required for offline viewing.

Production offline browser checks: `npm run test:offline`. This builds an isolated production app on port 3100 and uses only `thirdeye_browser_test`; stop any other server on that port first. The normal browser suite continues to use its isolated development server. Test download, network loss, full reload, space details, logout cleanup, draft persistence, explicit sync and a concurrent server revision at a 390 px viewport.

Verification (25 October 2026): lint and TypeScript passed; 289 unit tests passed (one existing skipped), 97 API integration tests passed, five existing browser scenarios passed, and two production offline browser scenarios passed. Production webpack build succeeded. The production offline scenarios cover a phone-width full offline reload, saved space details, logout cleanup, owner draft recovery, explicit server synchronization and preservation of a local draft when the server revision changes. Phone screenshots were reviewed. Next.js reported its existing security-upgrade advisory during the build; dependencies were not upgraded as part of offline support.
