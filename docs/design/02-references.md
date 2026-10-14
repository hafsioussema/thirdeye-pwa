# 02 · References

**Count: 2 usable references**, both supplied by you from Pinterest (my own automated Pinterest search was blocked by its login wall, see `00-tooling.md`).
That is fewer than 6, so the gaps are filled by `ui-ux-pro-max` rules and, once you have a key, 21st.dev. Pin URLs were not included with the images: add them below.
Images are stored privately in `docs/design/references/` (gitignored). Patterns only: never reuse a pin's image, logo, text, illustration or brand.

Still missing, to collect with `02-pinterest-keywords.md`: **dashboard / app shell (desktop + tablet)** and **mobile field flows**, plus a few more landing and auth examples.

## R1 · Account creation, split screen with floating card

* File: `references/auth-01-split-card.png` · pin URL: _add_ · search it matches: "login page split screen design" · screen type: auth (sign up), shown in a tablet frame.
* What it is: left half a full-bleed 3D illustration scene on a soft green gradient; right a white floating card (large radius) with a centred logo, big two-line title, pill inputs (email, password with eye toggle), a lime pill button, "or sign up with" and three tinted square social buttons, legal line with green links, "Have an account? Log in" at the bottom.

**Borrow**
* Split layout with the form as a floating card on top of a brand panel.
* One centred, narrow column inside the card; one primary button; secondary options grouped under a short divider.
* Pill-shaped primary action, show/hide password toggle, social buttons as a compact row, legal text directly under the actions, the alternate action ("Se connecter") pinned at the card bottom.
* Green link colour for legal and alternate-action links (we underline them too).

**Do NOT copy**
* The 3D character illustration, the clock/cactus scene, the device frame, the logo and the copy.
* Placeholder-only fields with a very light grey border (fails the 3:1 control-border rule): we use visible labels and `border-strong`.
* The title size (two lines of giant type) for a form that needs to be quick; ours is `h2`.
* GitHub/Microsoft social buttons: only providers we actually support.

## R2 · Consulting landing page, inset panels and bento cards

* File: `references/landing-01-inset-bento.webp` · pin URL: _add_ · search it matches: "SaaS landing page design" · screen type: landing page (desktop, long scroll).
* What it is: the page is a stack of rounded panels inset from the viewport edge. Hero panel with a full-bleed photo, nav inside it (logo, links with chevrons, a pill, a circular search button, a lime "Contact" pill), left-aligned headline with a thin accent rule, lime pill CTA plus a circular arrow button, a slim 01/03 progress indicator on the right and three frosted tabs along the bottom. Below: three bento cards (pill category tag top-left, circular arrow button top-right, title, image at the bottom; the middle one filled with lime), then a centred section with a pill tag, a light headline and four image tiles with circular lime icon badges.

**Borrow**
* Rounded, inset section panels as the page's rhythm.
* Nav inside the hero panel with a single bright pill CTA; circular icon buttons for secondary actions (search, arrow).
* Pill tags that classify a card (category), circular arrow button as the "go" affordance.
* A three-card bento where exactly one card carries the accent fill (matches our "one coral moment").
* A centred section header followed by a row of tiles with circular icon badges.

**Do NOT copy**
* Stock photography of people; we show product (booking calendar, campaign dashboard, phone check-in).
* White/light headline laid over a photo: the contrast varies across the image, so the hero text sits on a flat panel.
* The 01/03 slider and frosted tabs as decoration (only keep them if they control something) and any auto-advancing hero.
* Lime as the accent (we use coral on petrol) and the consulting copy, logo and layout details like the cut-out shape on the middle card.

## Archetypes chosen

| Screen | Archetype | Based on |
|---|---|---|
| Landing page | Inset sections + audience bento | R2 |
| App dashboard shell | Adaptive sidebar + bottom bar | no pin yet: `ui-ux-pro-max` navigation and chart rules (provisional) |
| Auth pages | Split brand panel + floating form card | R1 |

Full descriptions (sections, grid, density) are in [01-direction.md](01-direction.md#template-archetypes).

## Where the two references agree (and what that decided)

* Both pair **deep green with a single bright action colour** on rounded white/pale-green surfaces: kept as petrol green + one coral accent.
* Both use **pill buttons and generous radii**: kept (`pill` for actions, `lg 20` for panels).
* Both keep the page quiet and let **one element** carry colour: turned into the "one coral moment per view" rule.
