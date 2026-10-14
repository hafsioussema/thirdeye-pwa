# 01 · Direction: A, "Pétrole et corail"

Status: **chosen** (you left the direction open, so the agent decided). Tokens are final for Prompt 2 unless you say otherwise.
Sources: [02-references.md](02-references.md) (your two Pinterest references), `frontend-design` (commit to a point of view, avoid the generic tells),
`ui-ux-pro-max` (UX/a11y rules and chart guidance, run locally), `scripts/design/check-contrast.mjs` (WCAG). Where a tool disagreed, this file wins (see "Overruled advice").

## Why A

Both references share one idea: **deep green ink on soft green-white grounds, with a single bright pop for actions** (Messimo's lime button on a dark-green scene,
Finovate's lime pills and filled card on green text). Direction A keeps that identity with a petrol green (`#0F6B63` / `#3FC1B2`) that reads as trust and money for grandes surfaces
and marques, and spends the "pop" on **coral** instead of lime. That is deliberate: near-black plus acid lime (direction C) is the most common generated look for B2B tools, and it makes
the accent unusable on light backgrounds (lime on `#F2F2EE` is 1.17:1). Coral on petrol is more ownable, has real contrast against dark ink for text on fills (5.9:1 light, 7.8:1 dark),
and gives the eye mark an iris that stands out in both themes. Direction C stays available as a one-file swap (`scripts/design/palettes.mjs`, `src/lib/brand.ts`) if you prefer lime.
Direction B (marine/orange) is the closest to a generic "fintech SaaS" and fits the references least.

## Palette (both themes)

Dark themes use a near-black petrol ground (never `#000`), raise surfaces by **lightening** (`bg` → `surface`), keep accents slightly desaturated, and avoid pure white for large areas.

| token | role | light | dark |
|---|---|---|---|
| `bg` | Page background | `#F4F7F6` | `#0C1211` |
| `surface` | Cards, sheets, inputs | `#FFFFFF` | `#141D1C` |
| `border` | Decorative hairline (cards, dividers) | `#D7E2E0` | `#25332F` |
| `border-strong` | Control borders (inputs, outlined buttons) *derived* | `#818F8D` | `#5F6B68` |
| `ink` | Text | `#10211F` | `#E6EEEC` |
| `ink-muted` | Secondary text | `#4A5E5B` | `#9DB1AD` |
| `primary` | Brand, links, focus ring, primary fills | `#0F6B63` | `#3FC1B2` |
| `on-primary` | Text on primary | `#FFFFFF` | `#0C1211` |
| `accent` | Coral FILL (CTA, iris, key marker) | `#FF6B4A` | `#FF8266` |
| `on-accent` | Text on accent | `#10211F` | `#0C1211` |
| `accent-strong` | Accent-coloured text/icons *derived* | `#B5543D` | `#FF8266` |
| `ring` | Focus ring *derived* | `#0F6B63` | `#3FC1B2` |

| status | light bg / text | dark bg / text |
|---|---|---|
| `success` | `#E3F6EE` / `#0B6B49` | `#0F3A2B` / `#4ADE9E` |
| `warning` | `#FFF3D6` / `#8A5200` | `#3A2A08` / `#F5C451` |
| `danger` | `#FDECEA` / `#B3261E` | `#3D1715` / `#FF8A85` |
| `info` | `#E6F1FE` / `#0F5FB8` | `#12284A` / `#7CB8FF` |

Usage rules that make the tokens safe:

* `accent` (coral) is a **fill**: buttons, the iris, one key marker per view. Text on it is always `on-accent`. Never use raw coral as text or a lone line/icon on a light ground (2.61:1); use `accent-strong`.
* `border` is decoration only (1.2:1 by design). Anything a user must find or operate (inputs, selects, checkboxes, outlined buttons) uses `border-strong` (3:1+).
* Focus: `outline: 2px solid var(--ring); outline-offset: 2px` on every interactive element, never removed; sticky bars must not cover the focused control.
* Links are underlined (colour is not the only cue) and use `primary`.
* Status never relies on colour alone: each status has an icon and a word.
* Charts: data series need 3:1 against `surface`; use `primary`, `accent-strong`/`accent`, and neutral steps, with direct labels, a table fallback and pattern/shape cues (Recharts; no red/green-only pairs). Decide the exact 6-colour series in Prompt 2 and run it through the checker.

## Typography

* **Figtree** for everything readable (display, UI, body). One family, hierarchy by weight and size: 700 display, 600 headings/buttons, 500 labels, 400 body. Supports French accents; **Arabic/RTL later needs a paired Arabic face** (IBM Plex Sans Arabic or Noto Sans Arabic, to validate when RTL starts). Loaded with `next/font` (self-hosted, `display: swap`), no Google CDN request.
* **JetBrains Mono** only for numbers that must align: prices, budgets, ROI, counters, IDs (`font-variant-numeric: tabular-nums`). Not for decorative labels.
* Scale (px / line-height): 12/16 caption, 14/20 small, **16/24 body** (never below 16 on mobile inputs), 18/28 lead, 20/28 h4, 24/32 h3, 32/40 h2, 44/48 h1, 64/68 hero (landing only, clamp from 40 on phones). Headings tracking `-0.02em` from 32px up, body `0`. Max line length 65 characters.
* Sentence case everywhere in French. No tracked ALL-CAPS labels. A pill tag may classify content (category, status, plan) but is never decoration above every heading.
* Voice: plain verbs, CTA says what happens ("Publier l'espace", "Réserver"), errors say the cause and the fix.

## Shape, spacing, depth, motion

* **Radii:** `sm 10` (inputs, selects, small controls) · `md 14` (menus, inner cards, table containers) · `lg 20` (cards, dialogs, sheets, landing sections) · `pill 9999` (buttons, tags, circular icon buttons). Borrowed from the references: pill buttons and tags, rounded inset sections.
* **Spacing:** 4px base: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96. Page gutters 16 (phone), 24 (tablet), 32 (desktop). App content max 1440; landing text blocks max 1200.
* **Touch:** every control at least 44×44 CSS px (24×24 is the WCAG floor), 8px between targets, `viewport-fit=cover` with `env(safe-area-inset-*)` on fixed bars.
* **Depth:** light theme = borders first (`border`), one shadow token only for floating layers (menus, dialogs, toasts): `0 8px 24px -8px rgb(16 33 31 / .18)`. Dark theme = no shadows, depth by surface lightness. No gradient washes, no glass blur as decoration (blur only to dim the page behind a modal).
* **Motion:** tokens 120ms (press, hover), 200ms (state change), 320ms (enter). Exit ≈ 0.65× enter. Enter `cubic-bezier(.2,.8,.2,1)`, exit `cubic-bezier(.4,0,1,1)`. Press = scale `.98`. Animate `transform`/`opacity` only. **One** orchestrated moment per page (the landing hero reveal); everything else answers an action (open, expand, confirm). Framer Motion is wrapped so `prefers-reduced-motion` turns movement into a plain fade or nothing. No auto-rotating carousels without a pause control.
* **One memorable thing:** the coral iris. At most one coral element per view (primary CTA, active nav marker, or the key figure), echoing the eye mark. Everything else stays petrol and neutral.

## Template archetypes

Derived from [02-references.md](02-references.md). Landing and auth come from your two pins; the app shell has no pin yet, so it is derived from `ui-ux-pro-max` navigation rules until you add dashboard/mobile references.

### Landing page: "inset sections + audience bento" (from Finovate)
1. The page sits on `bg` with a 12px (phone) to 20px (desktop) inset; each major section is a rounded `lg` container, so the page reads as stacked panels, not a long scroll.
2. Header lives inside the hero panel: logo, 4 nav links, pill "Se connecter", coral pill "Demander une démo". Collapses to a 44px menu button on phones.
3. Hero panel: left-aligned headline, one sentence, one coral CTA with a circular arrow button, plus a real product view (booking calendar / campaign dashboard) instead of stock photography. A short row of 3 glass-free tags below ("Espaces", "Campagnes", "Terrain") that scroll to the audience cards. Hero text sits on a flat `surface`/petrol panel, never over a photo (the reference's white-on-photo headline is low contrast).
4. Audience bento (3 cards): Grandes surfaces · Marques · Équipes terrain. White cards with a pill category tag and a circular arrow button; the middle card is the single coral-filled card. Each has a product crop at the bottom.
5. How it works: 4 steps in a row (this is a real sequence, so numbering is justified) with circular icon badges; ROI band with mono figures; a phone mock of the field PWA (check-in) next to a short list of mission features; pricing/CTA panel; footer.
6. Density: airy (section padding 64–96 desktop, 40 phone). Corners `lg`. Motion: the hero reveal only.

### App shell: "adaptive sidebar + bottom bar" (provisional)
1. ≥1024px: left sidebar 264px (collapsible to 72px icon rail), logo top, nav grouped by task, tenant/user menu at the bottom; active item = `primary` tint pill with a coral dot. Top bar: page title, global search, notifications, theme toggle.
2. <1024px: no sidebar; top bar (title + search icon) and a bottom nav of at most 5 destinations with icon **and** label; the rest under "Plus". Field roles get a different set (Missions, Check-in, Rapports, Profil).
3. Content on `bg`, panels as `surface` cards with `border`; page header with one primary action. KPI cards in a responsive grid (2 up phone, 4 up desktop) with mono figures and a text trend; tables become stacked cards under 640px.
4. Density: medium. Corners `lg` for panels, `md` for tables. Every chart ships with a text summary and a table view.

### Auth pages: "split brand panel + floating form card" (from Messimo)
1. ≥1024px: two halves. Left: brand panel on petrol with the eye mark, one value sentence and a product visual (no 3D character illustration). Right: `surface` form card, `lg` radius, centred column, max 400px.
2. Card: logo, title (h2, sentence case), email and password fields with visible labels (not placeholder-only) and show/hide eye, one coral/primary button full width, divider "ou", then social buttons only where we support them. Legal text below with underlined links; "Déjà un compte ? Se connecter" at the bottom.
3. Phones: the brand panel disappears; the card fills the screen on `bg` with safe-area padding; password-manager and paste allowed; errors under each field plus a focusable summary after a failed submit.
4. Register adds a role picker (Entreprise, Chef de projet, Agent terrain) as three large selectable cards; Admin-created roles never appear.
5. Density: calm. Corners `lg` card, `sm` inputs, pill buttons.

## Logo concept

An **eye mark** built from three shapes, plus the wordmark **ThirdEye**.

* Almond: two mirrored arcs (`surface` on petrol, or `ink` on light), pointed corners, slightly flat so it reads at 16px.
* Iris: a circle in **coral** (`accent`), diameter ≈ 36% of the almond width, centred. It is the product's "focus": the one place a view is looking.
* Pupil: a circle in `ink`/`bg`, ≈ 40% of the iris.
* Wordmark: Figtree 700, `-0.02em`, "ThirdEye" in one word with a capital E, no icon inside the letters.
* Lockups: horizontal (mark + wordmark) for headers, mark only for app icon/favicon (already generated into `public/icons`, see `src/lib/brand.ts` and `npm run icons`), one-colour version in `ink` or white for contracts and PDFs. Clear space = one iris diameter; minimum mark size 16px.
* Dark theme: almond in `ink` (light), iris `accent` dark value `#FF8266`, pupil in `bg`.
* Meaning: "third eye" = oversight. The iris doubles as the UI's one-coral-moment rule.

## WCAG check (AA)

`node scripts/design/check-contrast.mjs A` runs 38 pairs per direction in both themes (text 4.5:1; control borders, focus rings and graphics 3:1; every status pair). Exit code is non-zero on any failure, so it can run in CI.

**Failures found in the brief's raw tokens and how they were fixed**

| Finding | Raw value | Fix |
|---|---|---|
| `border` used for form controls | 1.23:1 light, 1.44:1 dark (needs 3:1) | Kept as decorative hairline; added derived `border-strong` (3.12:1 / 3.41:1) for anything operable |
| Coral accent as text/icon on light grounds | 2.61:1 on `bg` (needs 4.5:1 for text) | Accent is fill-only; added derived `accent-strong` `#B5543D` (4.88:1 on surface) for text/icons |
| No focus-ring token | n/a | Added `ring` = `primary` (6.36:1 light / 7.76:1 dark vs surface), 2px with 2px offset |
| Direction C lime accent on light bg | 1.17:1 | Another reason C was not chosen |

Everything else in the brief passed untouched: text, muted text, on-primary, on-accent and all 8 status pairs.

Key ratios for the chosen direction:

| pair | need | light | dark |
|---|---|---|---|
| ink on bg | 4.5:1 | 15.47 | 16.04 |
| ink-muted on bg | 4.5:1 | 6.40 | 8.40 |
| ink-muted on surface | 4.5:1 | 6.90 | 7.63 |
| on-primary on primary | 4.5:1 | 6.36 | 8.54 |
| on-accent on accent | 4.5:1 | 5.92 | 7.78 |
| primary (links) on bg | 4.5:1 | 5.90 | 8.54 |
| accent-strong on surface | 4.5:1 | 4.88 | 7.07 |
| border-strong vs bg | 3:1 | 3.12 | 3.41 |
| focus ring vs surface | 3:1 | 6.36 | 7.76 |


## Overruled advice

* `ui-ux-pro-max --design-system` proposed glassmorphism, Plus Jakarta Sans and a blue/orange palette for "B2B marketplace". Rejected: glass blur as decoration and a generic blue conflict with this direction and with the references. Kept from it: contrast, focus, touch-target, reduced-motion, adaptive-navigation and chart-accessibility rules.
* `frontend-design` warns against near-black + acid accent, eyebrow caps, numbering without sequence and gradient washes: all applied above.
* `impeccable` (critique/polish) is not run yet: there is no screen to critique. It is the pass at the end of Prompts 3 and 4.
