# 05 · Stitch round 1 (review before implementing)

Stitch project: **"ThirdEye (app actuelle)"**, id `6843596268923369539` (private, in your Stitch account). Design system: **"ThirdEye B2B Market"**, created from `.stitch/DESIGN.md`.
Sent: 6 screenshots of the current app (landing desktop + mobile, login, register, dashboard desktop + mobile) + the app context and an improvement brief. Stitch edited each screen (model `edit_screens`); previews and HTML are in `docs/design/references/stitch-out/` (gitignored).

## What Stitch did
It stayed very faithful to our system (petrol, one coral, Figtree, pill buttons) and refined rather than reinvented. Round 1 is evolutionary, not a leap.

## Worth adopting (after your review)
* **Dashboard:** per-campaign consumption (progress + "76 %") instead of only budget, a "Dernière mise à jour" line, "Voir tout (3)", avatar in the phone header, a quieter active-nav marker (petrol dot instead of coral). Needs real campaign data later.
* **Landing hero:** a sticky top bar above the green panel (clearer navigation), and a summary strip under the plan ("Emplacement actif · Tête de gondole · tarif / semaine") instead of a floating card.
* **Auth:** the plan card on the brand panel gets a title and an "actif" tag; the register role cards get radio indicators (clearer selection).
* **Phone dashboard:** richer first campaign card (period, total budget, consumption bar).

## Reject or fix if adopted
* **All-caps tracked labels** on KPI cards ("BUDGET ENGAGÉ") and mono micro-labels: against our rule.
* **Low-contrast plan labels** (A1, B2... in light gray on hatch): fails AA; ours are ink on white.
* **Gradient fade under charts** and shadows: we use a flat tint.
* **More than one coral element per screen** (landing: nav button, hero CTA, chosen space, tags).
* **Invented content:** price "1 200 TND" (ours 2 450), "Promo Fraîcheur", "Carrefour Marsa", "PLAN #084-B", "© 2025 ThirdEye Inc.", a "Oublié ?" password link (no reset feature exists), a "Mesure" nav item. Anything shown must exist or be labelled as an example.
* **Em dashes** appear in some labels ("Allée Principale — Hypermarché"): banned in our copy.

## Honest verdict
Stitch's value here is small, local ideas, not a new direction. For a bolder result: ask Stitch for variants (`generate_variants`, wide creative range) of the hero and the dashboard, compare, and take the best ideas into our components. Nothing from Stitch is implemented yet.
