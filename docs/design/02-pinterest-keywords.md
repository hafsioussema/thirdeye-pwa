# Pinterest search keywords (manual)

ThirdEye is a PWA used on **phones (field teams) and desktops (grandes surfaces, marques)**, so for each area look for a mobile AND a web reference.
Add "UI" or "web app" / "mobile app" to steer Pinterest away from print and moodboards.

## 1. Landing page (public site)
- B2B SaaS landing page design
- marketplace landing page UI
- retail media platform website design
- advertising platform landing page
- SaaS landing page bento grid
- dark SaaS landing page

## 2. App shell and dashboards (desktop + tablet)
- B2B SaaS dashboard UI sidebar
- campaign management dashboard UI
- analytics dashboard dark mode UI
- marketplace booking platform UI
- availability calendar booking UI
- ROI report dashboard UI
- invoice and payment dashboard UI
- contract signing flow UI
- admin dashboard responsive web app

## 3. Auth and onboarding
- login page split screen design
- SaaS sign up page UI
- onboarding flow SaaS UI
- role selection onboarding UI

## 4. Mobile / PWA (field teams)
- field service mobile app UI
- GPS check-in mobile app UI
- mission task list mobile app UI
- bottom navigation dashboard mobile app
- dark mode mobile dashboard UI
- responsive dashboard mobile and desktop
- PWA app UI design

## 5. Domain flavour (optional)
- retail space booking app UI
- in-store advertising platform UI
- promotional space listing map UI

## How to collect
1. Open 2 to 3 good pins per keyword at full size and save the image (right click → Save image, or a screenshot).
2. Aim for **12 to 16 images total**: at least 3 landing, 4 dashboard/app shell, 2 auth, 3 mobile; mix light and dark.
3. Put them in `docs/design/references/` named `landing-01.png`, `dashboard-01.png`, `auth-01.png`, `mobile-01.png`, ... (the folder is gitignored).
4. Note the pin URL of each in `docs/design/references/urls.txt` (one per line: `file URL`).
5. Tell Claude "references ready": it reads the images, writes `02-references.md` (what to borrow, what NOT to copy), picks the three template archetypes and finishes the direction (`01-direction.md`) with the WCAG check.

Patterns only: layout, hierarchy, density, spacing, component shapes. Never reuse a pin's images, logos, text or branding.
