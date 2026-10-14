# Next

**Done: Prompt 2 (foundation)**, see [03-foundation.md](03-foundation.md).

**Done: Prompts 2, 3, 4 and the app shell** (see [04-screens.md](04-screens.md)).

**Next:** your review of the screens, then real features behind the placeholders (spaces, bookings, campaigns, contracts, payments, missions in the backend).

## Needs you before or during Prompt 2
1. **More references (optional but recommended):** dashboard/app shell and mobile field flows (keywords in `02-pinterest-keywords.md`). Drop images into `docs/design/references/` and add pin URLs to `02-references.md`. Until then the app shell archetype is provisional.
2. **Approve the shadcn MCP** (shows "Pending approval" in `claude mcp list`): run `claude` in the project once and accept it.
3. **21st.dev key (optional):** create one at https://21st.dev/mcp and set `API_KEY_21ST`. Without it, landing/auth blocks are rebuilt from the references and `ui-ux-pro-max`.
4. Confirm **direction A** (or say "C" for lime): a one-file swap in `scripts/design/palettes.mjs` and `src/lib/brand.ts`.

## Needs you
1. Review the screens (run `npm run dev`, open `/`, `/inscription`, `/connexion`; `/design` for components). Say what to change: copy, colours (A or C), photography or not.
2. Restart Claude Code so 21st.dev tools load, then I can pull more blocks (pricing, testimonials) if you want them.
3. Decide the next feature slice (suggestion: hypermarket publishes spaces + company books them, since the dashboard and landing already show that flow).
