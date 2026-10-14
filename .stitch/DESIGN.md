# Design System: ThirdEye
**Project ID:** _(fill in after creating the Stitch project; `stitch::manage-design-system` records it here)_

Source of truth in code: `docs/design/01-direction.md` and `scripts/design/palettes.mjs`. If this file and the code disagree, the code wins; regenerate this file with `npm run tokens` values.

## 1. Visual Theme & Atmosphere
A calm, trustworthy B2B marketplace connecting hypermarkets, brands and field teams, in French (right-to-left Arabic later). Quiet surfaces, one confident accent. Confident rather than playful: rounded, pill-shaped actions on pale green-white grounds, deep petrol green for brand moments, and **a single coral accent per screen**, echoing the iris of the eye logo. Density is medium: airy on the marketing site, compact and scannable inside the app. Light and dark themes are designed together; dark is a near-black petrol ground, never pure black, and depth comes from lighter surfaces instead of shadows.
Avoid: purple or indigo, gradient washes, glassmorphism, stock-photo people, all-caps eyebrow labels, equal rows of icon cards, big "hero metric" numbers.

## 2. Color Palette & Roles
**Light theme**
* Pale Mist Green (#F4F7F6): page background.
* Pure White (#FFFFFF): cards, inputs, sheets.
* Soft Sage Hairline (#D7E2E0): decorative dividers and card outlines only (never for controls).
* Slate Sage (#818F8D): outlines of every operable control (inputs, outlined buttons); meets 3:1.
* Deep Forest Ink (#10211F): text.
* Muted Pine (#4A5E5B): secondary text.
* Petrol Green (#0F6B63): brand, primary buttons, links, focus ring, deep brand panels (hero, closing call to action).
* Signal Coral (#FF6B4A): the one accent fill (primary call to action, the chosen space, the logo iris). Text on it is Deep Forest Ink (#10211F). For coral-coloured text or icons use Burnt Coral (#B5543D).
* Pale Clay (#E4EBEA): subtle fills for hover rows and skeletons.

**Dark theme**
* Midnight Petrol (#0C1211): page background. * Lifted Petrol (#141D1C): cards and inputs. * Charcoal Sage (#25332F): hairlines. * Smoke Sage (#5F6B68): control outlines. * Soft Mint Mist (#E6EEEC): text. * Fog Sage (#9DB1AD): secondary text. * Bright Mint Teal (#3FC1B2): brand, primary buttons, focus ring. * Warm Coral (#FF8266): accent fill, with Midnight Petrol (#0C1211) text. * Deep Teal Panel (#1E4440): hero and closing panels.

**Status pairs (background / text)**: success Mint (#E3F6EE / #0B6B49, dark #0F3A2B / #4ADE9E), warning Cream (#FFF3D6 / #8A5200, dark #3A2A08 / #F5C451), danger Blush (#FDECEA / #B3261E, dark #3D1715 / #FF8A85), info Sky (#E6F1FE / #0F5FB8, dark #12284A / #7CB8FF). Status is always shown with an icon and a word, never by colour alone.

All text and control pairs meet WCAG AA (4.5:1 text, 3:1 controls and focus).

## 3. Typography Rules
* **Figtree** for everything readable: bold (700) for display and headlines with slightly tight tracking (-0.02em), semibold (600) for headings and buttons, medium (500) for labels, regular (400) for body. Sentence case, never tracked all-caps.
* **JetBrains Mono** only for numbers that must align: prices, budgets, counts, times (tabular figures).
* Body 16px / 24px, never smaller on mobile inputs; headings balanced; max line length about 65 characters. Display sizes clamp from 32px (phones) to 56px (desktop).

## 4. Component Stylings
* **Buttons:** Pill-shaped, at least 44px tall. Primary = Petrol Green fill with white text. Accent = Signal Coral fill with dark ink text (one per screen). Outline = white fill with a Slate Sage outline. Ghost and text links are underlined. Gentle press feedback (scale 0.98).
* **Cards/Containers:** Generously rounded (20px) with a 1px Soft Sage Hairline and no shadow in light theme; lifted surface and no shadow in dark theme. Floating layers (menus, dialogs) get one soft, tinted shadow. Section panels on the marketing site are large rounded blocks inset from the page edge.
* **Inputs/Forms:** 48px tall, 10px corners, Slate Sage outline, visible label above (never placeholder-only), helper text below, errors in Blush with an explanatory sentence.
* **Tags and badges:** Pill-shaped, soft tinted fills with an icon, used for status and category.
* **Navigation:** Desktop sidebar (264px) with a tinted pill for the active item and a small coral dot; phones use a top bar and a bottom bar of at most five icon-and-label destinations. Logo = almond eye with a coral iris and wordmark "ThirdEye".
* **Charts:** Single petrol line with a faint petrol area, direct value labels, a text summary and a table alternative.

## 5. Layout Principles
Mobile first; breakpoints at 640, 768, 1024 and 1280px. Page gutters 16px (phone), 24px (tablet), 32px (desktop); marketing content max 1280px, app content max 1152px. Spacing scale 4, 8, 12, 16, 24, 32, 48, 64, 96. Asymmetric bento grids for the audience section, a connected numbered timeline for sequences, and two-column cards on tablets where a table would wrap. Respect device safe areas for fixed bars. Motion: transform and opacity only, 120 to 320ms, one orchestrated moment per page, honour reduced motion.

## 6. Product Context
Roles: hypermarkets publish promotional spaces, brands (companies) book them and run campaigns, field teams (agents and project managers) run missions with GPS check-in. Primary screens: landing, login, register, business dashboard, field mission check-in, HR applicants, admin users. Language: French.
