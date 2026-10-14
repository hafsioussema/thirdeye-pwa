# 04 · Screens (Prompts 3 and 4, plus the app shell)

Built 2026-10-14 on the foundation in [03-foundation.md](03-foundation.md). Direction A, French only, light and dark, phone to desktop.
Skills applied: `frontend-design` (one memorable thing, no generic tells), `ui-ux-pro-max` (touch, focus, nav, chart rules), `design-taste-frontend` (anti-slop rules below).
21st.dev was connected but its tools only load in a new Claude Code session, so blocks were rebuilt from your two Pinterest references instead.

**Design read:** B2B marketplace for retail buyers, brands and field teams, trust-first but distinctive, Tailwind + shadcn base. Dials: variance 6, motion 4, density 4.

## Routes
| Route | What | Access |
|---|---|---|
| `/` | Landing | public |
| `/connexion`, `/inscription` | Login, register (role cards) | public |
| `/changer-mot-de-passe` | Replace a temporary password | any, restricted allowed |
| `/profil` | Applicant holding page + profile form (PM / agent not yet hired) | restricted staff |
| `/app` | Business dashboard (company, hypermarket, project manager) | hired |
| `/app/missions` | Field mission + GPS check-in | agent, project manager |
| `/app/candidatures` | Applicants, hire action (real data) | HR manager |
| `/app/utilisateurs` | All users, create account, deactivate (real data) | admin |
| `/app/<section>` | "Coming soon" empty state for nav entries without a screen (spaces, bookings, contracts, payments, teams, reports, staff) | per role |
| `/design` | Component sheet, 404 in production | dev |

Role homes live in `src/lib/nav.ts` (`homeRoute`). Logging in routes by account state: temporary password → change it; unhired staff → `/profil`; otherwise `/app` (or the `next` page).

## Landing (archetype: inset sections + audience bento)
Hero panel (deep petrol) with the header inside it, a 2-line headline, a 20-word lead, one coral CTA and a text link. The visual is a hypermarket plan with one coral "chosen" space (the iris of the brand) and a booking card that settles in: **the page's one orchestrated motion**. Then an asymmetric bento with three different grounds (coral for the buyer, tinted neutral for stores, deep panel for field teams), four numbered steps (a real sequence), a campaign report with a chart, a phone showing the real mission component, and a closing panel. Chart has a text summary and a data table.

## Taste-rule decisions
* No tracked all-caps eyebrows, no numbered section labels, no decorative dots, no scroll cues, no logo wall with invented customers, no photo captions, zero em or en dashes (enforced by `test/copy.test.ts`).
* One label per intent: "Créer un compte" for sign-up everywhere, "Se connecter" for login everywhere.
* Equal three-card row replaced by an asymmetric bento; no section repeats a layout family more than twice in a row.
* **Deviations, on purpose:** (1) no stock photography: the visuals are product components (plan, report, mission card), because the subject is the product and stock people do not say anything about it. If you want photography later, drop images in `public/` and swap them into the audience cards. (2) `lucide-react` instead of Phosphor, because your stack named it. (3) `framer-motion` is installed but unused: motion is CSS only, at dial 4.
* All sample numbers (24 000 TND, × 2,6, 2 450 TND) are labelled "exemple".

## Auth (archetype: brand panel + floating form card)
Sticky petrol panel with the plan on large screens; on phones the card fills the screen. Visible labels, show/hide password, paste and password managers allowed, errors under the field plus a focusable summary that links to each field, server errors mapped to plain French. Role picker is a radio group of three cards. If you arrive with `?next=` and an expired access cookie, the login page silently tries the refresh cookie first.

## App shell
Sidebar ≥1024px (active item = tinted pill with a coral dot), top bar + bottom nav below with icon **and** label (short labels where needed). Pages stream behind a skeleton. `instant = false` is set on the per-user segments because a static shell makes no sense for signed-in content (Next docs, instant navigation → opting out).

## Verification done
* `npm run lint`, `typecheck`, `test` (24), `test:e2e` (34), production `build` all pass.
* axe-core 4.10 (WCAG 2.2 A/AA + best practice) on landing, login, register, dashboard, missions, admin users (form open): **0 violations in light and dark**. Not run: HR page, profile page, change-password page (same components).
* Looked at in a real browser: landing light/dark, register (empty and error), dashboard desktop and 390px, HR list and hire action, applicant page, missions with denied location, admin page dark. Hiring takes effect on the person's next login.
* Not verified: the GPS success path (needs a real position), iOS Safari, Arabic/RTL, 21st.dev blocks, `impeccable` polish pass (launcher downloads a binary; not run).

## Known gaps
* Sections marked "coming soon" and the campaign/booking data are placeholders: there is no backend for them yet.
* Dashboard and campaign figures are sample data. Check-in is not stored anywhere yet.
* No install prompt UI; on iPhone the user adds the app via Share → Sur l'écran d'accueil.
* `/api/docs` Swagger UI still uses its own default look.

## Polish pass (Impeccable critique + layout + adapt, 2026-10-14)
Inspected at 375, 390, 820 and 1440px in light and dark; fixes, all verified again afterwards:
* **Header:** inline links only from 1024px; below that a menu button (at 820px "Pour qui" used to wrap onto two lines).
* **Audience bento:** removed the small label pills above each heading (a "kicker", which Impeccable bans); the audience name is now the heading. The giant "× 2,6" (hero-metric template) was replaced by two real campaign cards (`CampaignCard`, shared with the dashboard).
* **Steps:** four identical icon+heading+text blocks became a connected numbered timeline (vertical rail on phones and tablets, horizontal from 1024px).
* **Footer:** one logo block, two account links, theme toggle, copyright; dropped the pointless "Produit" link.
* **Hero:** secondary action is a plain link aligned to the content edge.
* **Dashboard:** KPIs four-up from 768px, campaign table only from 1024px (sidebar layout), two-column cards on tablets, `nowrap` on periods and amounts (`24 000 TND` no longer splits).
* **Auth:** logo shown above the card on small screens (the brand panel is desktop only); top bar is a landmark.
* **App bar:** removed the decorative backdrop blur.
* **Results:** `impeccable detect` on `src/app` and `src/components`: 0 findings; axe-core 4.10 (WCAG 2.2 AA): 0 violations on the landing page in both themes, no horizontal overflow at any tested width; lint, typecheck, 24 unit and 34 e2e tests pass.
* Not done: Impeccable's formal dual sub-agent critique with a persisted snapshot (the review and detector were run directly instead); `PRODUCT.md` does not exist yet (`/impeccable init` would create it).
