# 00 · Design tooling

Inventory taken 2026-10-13 with `claude mcp list`, `claude plugin list`, `~/.claude/skills` and the session skill list.
Restart note: project-scoped additions (`.claude/skills/*`, `.mcp.json`) are only picked up by a **new Claude Code session**; this session used
`ui-ux-pro-max` through its local script and could not use the shadcn MCP.

| Tool | Status | Source / command | What it is used for |
|---|---|---|---|
| Playwright MCP | **already present** | Plugin `playwright@synced`, server `plugin:playwright:playwright` (`npx @playwright/mcp@latest`), shows ✔ Connected | Browser control and screenshots (Pinterest research, later visual QA of every screen) |
| Skill `frontend-design` | **already present** | Plugin `frontend-design@synced` (skill `frontend-design:frontend-design`) | Run before writing any UI code, to commit to a distinctive direction instead of defaults |
| Skill `impeccable` | **already present** | `~/.claude/skills/impeccable` (v4.5.2, Apache-2.0) | Critique and polish pass on every screen. Not run yet in this phase (no UI built). Its launcher downloads a binary on first run, so it is only run when a screen exists |
| Context7 | **already present** | claude.ai connector `Context7` (`https://mcp.context7.com/mcp`), ✔ Connected. The separate plugin entry `plugin:context7:context7` shows "Needs authentication"; it duplicates the connector and was left alone | Current docs for Next.js, Tailwind, shadcn, next-intl, Recharts, Framer Motion |
| Skill **UI UX Pro Max** | **installed** | Official repo `github.com/nextlevelbuilder/ui-ux-pro-max-skill` (MIT), npm `ui-ux-pro-max-cli`: `npx -y ui-ux-pro-max-cli init --ai claude` → `.claude/skills/ui-ux-pro-max/` (+ `ui-styling`). Needs Python 3 (3.11.7 present); scripts are stdlib-only and local | Cross-check palette, type pairing, style and UX/accessibility rules (`python3 .claude/skills/ui-ux-pro-max/scripts/search.py "<query>" --design-system`). Its generic recommendation (glassmorphism, blue/orange) is advice only: `01-direction.md` wins |
| Skill `ui-styling` | installed with the package | same package | shadcn/ui + Tailwind guidance for Prompt 2 |
| MCP **shadcn/ui** | **installed, pending approval** | Official docs `ui.shadcn.com/docs/mcp`: `npx shadcn@latest mcp init --client claude` → project `.mcp.json` (`npx shadcn@latest mcp`). No API key for the public registry | Browse/search/install shadcn components in Prompt 2. `claude mcp list` shows `⏸ Pending approval`: **you must approve it once** by running `claude` in the project and accepting the `.mcp.json` server |
| MCP **21st.dev Magic** (now "21st MCP") | **blocked: needs your API key** | Official `github.com/21st-dev/magic-mcp`: `npx @21st-dev/cli@latest init --client claude`, or HTTP server `https://21st.dev/api/mcp` with header `x-api-key`. The `21st` plugin and its skill `21st:21st-ui` are already synced into your account, but the server has no key (`API_KEY_21ST`) | Reference blocks (hero, bento, pricing, auth, dashboard shells). **What I need from you:** create a free key at `https://21st.dev/mcp` and set it as environment variable `API_KEY_21ST` for Claude Code. I did not run the CLI (it would start an account/login flow) and invented no key. Until then Prompt 3/4 get their references from Pinterest and `ui-ux-pro-max` |

## Extra tools considered (none added)

Nothing was added: the useful categories are already covered, and every extra skill is one more thing that can inject instructions.

| Need | Already covered by |
|---|---|
| UI review / accessibility | `design` plugin (`design:accessibility-review`, `design:design-critique`), `impeccable audit/critique`, `ui-ux-pro-max` UX rules |
| Design tokens / design system | `design:design-system`, `impeccable extract/document`, `scripts/design/check-contrast.mjs` (WCAG check of the palettes) |
| Component library | shadcn MCP (pending approval), `ui-styling`, `21st` (once keyed) |
| Real-app UI references | Pinterest via Playwright (see `02-references.md`). The Mobbin connector is attached but returns "requires a paid plan" |

Worth adding in Prompt 2, as a dev dependency rather than a skill: `@axe-core/playwright` for automated accessibility scans in the e2e run.

## Removed after install

The `ui-ux-pro-max-cli` package also installs `design`, `brand`, `banner-design`, `slides` and `design-system` skills. `design` generates logos/CIP images through the
Gemini API (`GEMINI_API_KEY`, `pip install google-genai`), which is credentials and a paid external service unrelated to this phase. I deleted those five folders
from `.claude/skills/` and kept `ui-ux-pro-max` and `ui-styling`. Re-run the installer if you want them back.

## Provenance checks done

* Repo and package names were taken from the official README (`nextlevelbuilder/ui-ux-pro-max-skill` → npm `ui-ux-pro-max-cli`, maintainer `mrgoonie`, MIT) and cross-checked against `npm view`.
* `ui-ux-pro-max` `SKILL.md` and scripts were read and grepped for network calls, subprocesses, secrets and install commands: the core skill is local data + stdlib Python, no network, no keys.
* `shadcn mcp init` also added `shadcn` to `package.json` and rewrote ~3,000 lines of `package-lock.json`; both were reverted (the MCP runs through `npx`, no local dependency needed).

## Used so far (2026-10-14)

* `frontend-design`: read before choosing the direction; its list of generic tells shaped `01-direction.md` (no near-black + acid accent, no decorative eyebrow caps, no gradient washes, one memorable element).
* `ui-ux-pro-max`: ran `typography`, `color`, `ux` and `chart` searches. Useful: contrast/focus/touch rules, adaptive navigation (sidebar ≥1024px, bottom bar ≤5 items), chart accessibility (text value beside the gauge, table fallback). Its palette and font suggestions were generic and were overruled.
* Playwright: Pinterest research (blocked by the login wall); PWA verification (service worker, offline fallback).
* Not run: `impeccable` (nothing to critique yet), shadcn MCP (pending approval), 21st (needs a key).

## Update 2026-10-14
* shadcn MCP: approved, `claude mcp list` shows Connected. 21st: registered in project `.mcp.json` (`x-api-key: ${API_KEY_21ST}`, key stays in `~/.claude/settings.json` env), shows Connected; its tools only load in a **new** Claude Code session.
* The plugin copy of 21st was not active in Claude Code (it is synced to claude.ai only), hence the project entry.
* Mobbin: connector attached but every call returns "requires a paid plan".
* `shadcn init` generated `export { cn } from "cn"` (shadcn's own package) and a grey oklch palette that overrode ours; both replaced (see 03-foundation.md).

## Google Stitch (added 2026-10-14)
* **Skills:** official `google-labs-code/stitch-skills` (Apache-2.0), installed with `npx plugins add google-labs-code/stitch-skills --scope project --target claude-code` into `stitch-design`, `stitch-build`, `stitch-utilities` (15 skills: generate-design, manage-design-system, design-md, react-components, shadcn-ui, enhance-prompt, ...). Read before use: the only network calls are `curl` downloads of Stitch asset URLs and an upload script to the Stitch API; the design-system skill asks for your confirmation before uploading. A restart of Claude Code is needed to load them.
* **MCP server:** `stitch` in `.mcp.json` → `https://stitch.googleapis.com/mcp`, header `X-Goog-Api-Key: ${STITCH_API_KEY}`. **Blocked until you add a key**: create it in Stitch (profile menu → Stitch settings → API key) and put `STITCH_API_KEY` in `~/.claude/settings.json` under `env`, like `API_KEY_21ST`. The header name comes from third-party guides (Google's README only names the env var), so it is verified when the server first connects.
* **Design brief for Stitch:** `.stitch/DESIGN.md` (our palette, type, shapes, layout rules). Upload it as the Stitch project's design system so generated screens use our tokens.
* Stitch is one-way: it generates HTML/Tailwind screens we can take ideas or markup from; there is no live sync. Anything adopted is rebuilt with our tokens and components (`docs/design/01-direction.md` wins).

## Status snapshot (2026-10-14)
| Tool | State |
|---|---|
| Playwright MCP, frontend-design, impeccable, Context7 | present (user level) |
| UI UX Pro Max, ui-styling | installed in `.claude/skills/` (not committed) |
| shadcn MCP, 21st MCP, Stitch MCP | in `.mcp.json`, Connected; keys `API_KEY_21ST` and `STITCH_API_KEY` live in `~/.claude/settings.json` `env`, never in the repo |
| Stitch skills | installed with `npx plugins add google-labs-code/stitch-skills --scope project --target claude-code` |
| Mobbin | attached, returns "requires a paid plan" |
| Tools load per session: restart Claude Code after adding a server (this session called Stitch through `@google/stitch-sdk` from a scratch folder instead) | |
