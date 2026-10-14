# 03 · Foundation (Prompt 2)

Built on 2026-10-14. Direction A (Pétrole et corail) as decided in [01-direction.md](01-direction.md).

## Stack added
Tailwind CSS 4 (`@tailwindcss/postcss`), shadcn/ui (Radix base, RTL-ready, `components.json`), `next-themes`, `next-intl`, `lucide-react`, `framer-motion`, `recharts`, `class-variance-authority`, `clsx` + `tailwind-merge`, `tw-animate-css`.
Fonts: Figtree + JetBrains Mono via `next/font` (self-hosted at build). Framer Motion and Recharts are installed but not used yet.

## How tokens flow (single source of truth)
```
scripts/design/palettes.mjs  ──►  scripts/design/check-contrast.mjs   (WCAG AA, runs in `npm test`)
        │
        └─► `npm run tokens [A|B|C]`  ──►  src/styles/tokens.css  (GENERATED, never edit)
                                              └─► src/app/globals.css  @theme inline  ──►  Tailwind/shadcn utilities
src/lib/brand.ts  ──►  manifest, theme-color, `npm run icons` (PWA icons)
```
Switching direction = edit `src/lib/brand.ts` colours, then `npm run tokens C && npm run icons`; `test/design.test.ts` fails if `tokens.css` is stale or any pair breaks AA.

## Tailwind names
| Utility | Token | Use |
|---|---|---|
| `bg-background` `text-foreground` | bg / ink | page, text |
| `bg-card` `border-border` | surface / border | cards (hairline, decorative) |
| `border-input` | border-strong | anything operable (3:1) |
| `text-muted-foreground` `bg-muted` | ink-muted / muted | secondary text, hover fills |
| `bg-primary` `text-primary-foreground` | primary / on-primary | main actions, links |
| `bg-pop` `text-pop-foreground` `text-pop-strong` | accent / on-accent / accent-strong | **the one accent per view**; `pop-strong` for accent-coloured text/icons |
| `bg-success-soft text-success` (also warning, danger, info) | status pairs | badges, alerts (always with an icon or word) |
| `rounded-sm / md / lg / pill` | 10 / 14 / 20 / ∞ | inputs, inner panels, cards, buttons |
shadcn's own `accent` is mapped to the neutral `muted` (hover fill); the brand accent is `pop`, so shadcn components never turn coral by accident.

## Components (`src/components`)
`ui/button` (variants default, pop, outline, ghost, destructive, link; all ≥44px), `ui/input`, `ui/label`, `ui/field` (label + hint/error with aria), `ui/card`, `ui/badge` (neutral + 4 statuses), `brand/logo` (eye mark + wordmark), `theme/theme-toggle` (light/system/dark radiogroup), `theme/theme-provider`.
The generated shadcn `button` was replaced (it was 32px tall). Add further shadcn components with `npx shadcn@latest add <name>`, then raise their hit areas to 44px and swap hard-coded colours for the tokens above.

## i18n
`next-intl`, French only, no URL prefix (`src/i18n/request.ts`, `messages/fr.json`). Server components: `getTranslations`; client: `useTranslations`. For Arabic/RTL: add a locale + messages, set `dir` in `app/layout.tsx`, use logical utilities (`ms-/me-/ps-/pe-/start-/end-`; already used), pair Figtree with an Arabic face.

## Preview page
`/design` (404 in production) shows every primitive; verified in light, dark and 390px width: no horizontal scroll, all controls ≥44px, focus ring visible.

## Checks
`npm run lint && npm run typecheck && npm test && npm run test:e2e` all pass (22 unit incl. WCAG + token sync, 34 e2e). e2e needs MongoDB (`docker compose up -d mongo`, or `MONGODB_URI=mongodb://localhost:27017/thirdeye_test` for a local mongod).
