# Module 6 (Engagement client): manual test guide

Everything below is checked by hand in the browser. Button names are the French labels on screen (the project manager area is English, noted where it differs).

## 0. Setup

```bash
docker compose up -d mongo
npm install
npm run seed:engagement        # adds the "Délice (démonstration)" scenario to demo.marque@thirdeye.local (only once)
npm run dev                    # http://localhost:3000
```

Accounts you need:

| Who | How |
|---|---|
| **Brand** (COMPANY) | `demo.marque@thirdeye.local` (the seed fills it), or any brand that has a campaign with an **accepted** booked stand |
| **Promoter** (SALES_PROMOTER) | Sign up at `/inscription` as "promoteur", then complete the profile wizard (phone, city, 20+ char bio, a skill), else the app redirects to `/profil` |
| **Project manager** | `pm@demo.tn` from `npm run seed:team` (already hired; English screens) |
| **Hypermarket** | `hyper.tunis.demo@thirdeye.local` is created by the seed with a random password printed once; or create one as admin |

Use a private window (or another browser) for the "customer" role: the public pages need no login. For the phone views, use the browser's device toolbar (mobile size) or open `http://<your-ip>:3000/...` on a phone (see docs/COMMANDS.md, "Test on a phone").

Menu: after login the left menu (bottom bar on a phone) shows **Engagement client**. Inside, the pill bar: *Vue d'ensemble, Enquêtes, Offres, Séances, Analyse, Valider un coupon*.

---

## 1. Surveys (brand) `/app/engagement/enquetes`

1. **Enquêtes → Nouvelle enquête.** Expect an empty builder with one rating question.
2. Type a *Titre*, fill *Question posée* ("Quelle note donnez-vous ?"), tick **Réponse obligatoire** and **Note de satisfaction (de 1 à 5) utilisée dans l'analyse**.
2b. **Image on a question:** in the question card click **Ajouter une image** (also reachable with Tab, activated with Enter or Space) and pick a JPEG, PNG or WebP photo. While uploading, save/publish, reorder/delete and preview are disabled. A thumbnail appears with a **Description de l'image** field (required: leave it empty and **Enregistrer le brouillon** and **Publier** stay disabled, with "Décrivez l'image en quelques mots."). **Changer l'image** replaces it, **Retirer l'image** removes it. A GIF/SVG or non-image file shows "Choisissez une image JPEG, PNG ou WebP."; a huge photo is shrunk automatically. Save and reload: the picture and description stay visible. New uploads are stored in MongoDB as base64 (`EngagementImage.data`); older binary uploads still display.
3. Click **Texte** (add a question), fill its prompt, tick **Afficher seulement selon une réponse précédente**: three selects appear (question / "est" / "à"); keep "au plus 3".
4. Click the **Aperçu** tab. Expect the customer form (the picture is shown above its question, with its description as alt text); set the rating to 5 → the conditional text question is hidden; set it to 2 → it appears. The note "Aperçu : rien n'est envoyé." shows and there is no send button.
5. Back to **Édition**. Empty a prompt → **Publier** stays disabled ("Remplissez toutes les questions…"). Try a condition that points to a later question (move the text question up with the arrow): a red message says a condition must refer to an earlier question.
6. **Enregistrer le brouillon** → "Enregistré", URL becomes `/enquetes/<id>`, badge *Brouillon*.
7. **Publier**. Expect badge *Publiée*, the note "Cette version est figée…", inputs disabled, buttons **Nouvelle version / Dupliquer / Archiver**.
8. **Nouvelle version**: you land on a draft `v2` (version chips v1 / v2 appear). Edit and save: v1 is unchanged (open the `v1` chip, still read-only).
9. **Dupliquer**: a new survey, version 1, draft. **Enquêtes** list shows one row per survey with its version.
10. **Archiver** a published version that no unfinished session uses → badge *Archivée*. If a session uses it: error "Une séance non terminée utilise encore cette version."

## 2. Offers (brand) `/app/engagement/offres`

1. **Nouvelle offre**: pick the campaign, *Titre*, *Réduction (TND)* `1`, *Quantité maximale* `5`, dates (today-1 → today+10). Type `1,2345` in the discount → red error "Montant invalide (3 décimales au plus)". **Enregistrer** → the offer page, badge *Brouillon*.
2. **Activer** → *Active*. **Suspendre** → *Suspendue* (note: no new coupon and no redemption while suspended). **Activer** again.
3. After a coupon exists (step 4 below), reopen the offer: *Réduction* and *Durée de vie* are disabled ("Verrouillé : des coupons existent"); lowering the quantity under the issued number is refused; changing the *Instructions* works and "Révision des conditions" goes up, but the coupon the customer already holds keeps the old wording (check `/coupon/<code>`).
4. **Archiver** → read-only; **Supprimer** exists only on an unused draft.

## 3. Sessions (brand) `/app/engagement/seances`

1. **Nouvelle séance**: name, campaign, **Stand réservé** (only accepted bookings listed; with a campaign without any: red "Aucun stand accepté…"), promoter e-mail (existing promoter), choose the survey (published version) and the offer, dates inside the stand's booking, target. **Enregistrer** → session page, badge *Brouillon*.
   - Wrong promoter e-mail (unknown or not a promoter) → "Aucun compte éligible avec cette adresse e-mail." (same message either way).
   - Dates outside the booked period → "La séance doit tenir dans la période du stand réservé."
2. **Planifier** → *Planifiée*; **Repasser en brouillon** works. **Ouvrir la séance** → *En cours* + "Accepte les réponses" and the **QR de participation** card (before the start time: "La séance n'a pas encore commencé.").
3. **Mettre en pause** → customers see "Séance en pause"; **Reprendre**. **Clôturer** (confirmation) → *Terminée*; **Archiver**.
4. QR card: **Copier le lien**, **Agrandir/Réduire**, **Renouveler le lien** (confirmation): the previous link now shows "Ce lien n'est plus valable".
5. **Accès à la séance**: add the promoter's (or the PM's) e-mail with *Gérer la séance* and/or *Valider les coupons*, **Donner l'accès**; **Retirer** revokes. The assigned promoter has no *Retirer* button. An e-mail of another hypermarket, or an unknown e-mail → "Aucun compte éligible…".
6. **Dupliquer**: new draft with the dates shifted a week (must still fit the stand booking, else an explanatory error).
7. Buttons **Voir l'analyse**, **Voir les réponses** (raw answers, brand only), **Valider un coupon**, **Saisie assistée**.

**Promoter view** (log in as the promoter): menu **Engagement client** → only the sessions given to them; the session page shows *Fiche de la séance*, counters, the QR, **Ouvrir/Pause/Reprendre/Clôturer**, but **no** analytics, no customer text, no *Planifier/Archiver*. A session not granted → 404. **PM view** (`pm@demo.tn`): same, in English, only after you grant access to their e-mail; before that "No sessions".

## 4. Customer on a phone `/participer/<token>` (no login)

1. Scan the QR (or open the copied link) in a private window.
2. Expect the title, an intro box ("sans compte…") and, if the session has an offer, "À la fin, vous pouvez recevoir un coupon : …". Press **Envoyer mes réponses** without answering the required rating → red "Merci de répondre à cette question."
3. Rating 5 → no conditional question; rating 2 → the conditional question appears. Type `<b>trop cher</b>` in a comment: it is shown/stored as plain text, never as bold.
4. **Envoyer** → "Merci pour votre avis", the coupon card (amount, QR, code `XXXX-XXXX-XXXX`, validity, instructions) and **Ouvrir la page du coupon**.
5. Reload the page: the coupon is shown again (kept in the browser). Double-tap **Envoyer** quickly: still one coupon (check the session counters: +1).
6. Quantity exhausted (set the offer to 1 coupon, answer twice): the second customer sees "Pas de coupon cette fois / Les coupons de cette offre sont épuisés. Vos réponses ont bien été prises en compte." and the answer still counts in the session.
7. While *En pause*, *Terminée*, or after **Renouveler le lien**, the page shows the matching message ("Séance en pause", "Séance terminée", "Ce lien n'est plus valable") and sends nothing.

## 5. Coupon page `/coupon/<code>`

Open from the coupon card: status "Coupon valable", frozen terms, QR. After redemption it reads "Coupon déjà utilisé" + date; **Actualiser** re-reads. A wrong code → "Coupon introuvable". Opening the page never uses the coupon.

## 6. Redemption `/app/engagement/valider` (brand or granted promoter/PM/hypermarket)

1. Type the code (any case, dashes optional) → **Vérifier**. Expect a card: title, amount, product, session, expiry, "Coupon valable", buttons **Confirmer l'utilisation** / **Valider un autre coupon**. Nothing is consumed yet (reload and verify again: still valid).
2. **Confirmer l'utilisation** → "Coupon utilisé". Verify the same code again → "Déjà utilisé" and no confirm button.
3. **Scanner avec la caméra** (HTTPS or localhost only) reads a coupon QR; refused permission → message asking to type the code.
4. Suspend the offer, verify a valid coupon → "Offre suspendue" (cannot confirm); reactivate → valid again. Close or archive the session: the coupon is still redeemable (late redemptions are allowed). Edit a coupon's `expiresAt` in the DB to the past → "Expiré".
5. A user without a grant (another promoter, another hypermarket, a PM without access) typing a valid code gets "Coupon introuvable, ou vous n'avez pas le droit de le valider." (same message as for a wrong code).
6. Two browser tabs confirming the same coupon: one succeeds, the other gets "Ce coupon a déjà été utilisé."

## 7. Analytics `/app/engagement/analyse` (brand)

- With the demo: yellow **Données de démonstration** banner; tiles Séances / Enquêtes complétées / Coupons émis / Coupons utilisés / Taux d'utilisation (e.g. "71 % ... 42 utilisés sur 59 émis") / Note moyenne ("sur N réponses notées").
- *Comparaison des séances* table: Tunis ≈ 71 %, Ariana ≈ 30 %, each with "x sur y". A brand-new session with nothing shows **Non disponible**, never 0 %.
- Filters: choose a campaign, *Du/Au* → **Appliquer** (the note under the form explains which date each count uses). `?sessionIds=<id>` filters to one session.
- *Participation par jour*, *Répartition des réponses* (bars with counts), *Définitions et limites* (open the accordion).
- Exports **CSV**, **PDF**, **Réponses (CSV)** download; the CSV text cells never start with `=`, and the PDF carries the demo warning.
- *À examiner*: appears when a burst is detected (e.g. 8+ answers in 60 seconds, from a script); wording says these are not accusations.

## 8. AI analyst (same page, "Analyste IA")

- **Without `GROQ_API_KEY`**: the panel says "L'analyste IA n'est pas activé" with how to enable it; everything above still works.
- **With a key** (`.env`: `GROQ_API_KEY=...`, restart): type or pick a sample question → **Analyser** ("L'analyse peut durer jusqu'à une minute et demie"). Expect a report with *Observé* / *Hypothèse* cards, session names cited, "À tester", limits, a collapsible *Activité de l'analyste (n appels d'outils)* listing `compare_sessions`, `get_feedback_sample`… and the line "Généré par l'IA (modèle)". Asking the identical question again says "Analyse réutilisée"; **Relancer sans réutiliser** forces a new run.
- *Suggestions à examiner*: **Créer le brouillon** on a "Question à ajouter" creates a new *draft* survey version (open it from the green link); on a "Variante d'offre" a new draft offer. The live survey/offer are untouched. **Écarter** dismisses. Accepting twice → "déjà traitée"; accepting after the survey got a newer published version → "n'est plus d'actualité".
- Quota/limit: a refused provider call shows "Le quota gratuit du fournisseur est atteint…" and nothing else breaks.

## 9. A/B experiment

1. **Séances → Nouvelle séance**, at the bottom tick **Tester deux variantes (A/B)**. A is the survey/offer chosen above. Fill *Nom du test*, names of A and B, pick a *different* survey version and/or offer for B (both surveys need the satisfaction rating). Choosing the same as A shows "La variante B est identique à A…".
2. **Enregistrer**, **Planifier**, **Ouvrir la séance**. The session page shows *Variante A* and *Variante B* lines.
3. Open the link in several private windows / browsers (each = a different customer): about half see survey/offer A, half B. Reload the same window: you keep the same variant. The page never says "test". Coupons show the amount of the customer's variant.
4. On the session page, **Test A/B** card: per variant the number of surveys, coupons issued, rate "x sur y", average rating "n réponses notées"; then the difference B minus A in points. Under 30 responses per variant it warns to read it as a hint, and it states no significance test is computed.
5. The promoter's briefing shows "Plusieurs offres sont testées…" instead of one offer.
6. A running experiment cannot be edited (draft only); a survey used as variant B cannot be archived while the session is unfinished.

## 10. Offline-assisted capture `/app/engagement/seances/<id>/saisie`

(Promoter with *Gérer la séance*, or the brand; reachable from the session page: **Saisie assistée**.)

1. Open the page **online once**: pill "En ligne", text "Une saisie assistée n'émet aucun coupon…", the survey form, "0 en attente d'envoi".
2. Type a customer's answers → **Envoyer mes réponses**. Online: "Saisie enregistrée sur l'appareil et envoyée." and the queue empties; the session's *Enquêtes envoyées* counter goes up and *Voir les réponses* shows the entry as "saisie assistée, sans coupon". No coupon is created.
3. Browser DevTools → Network → **Offline** (or airplane mode): pill turns "Hors ligne" with the explanation. Type 3 customers: each says "Saisie enregistrée sur l'appareil…", the counter shows "3 en attente d'envoi" and the *Saisies sur cet appareil* list shows them. The entries survive a reload (IndexedDB: DevTools → Application → IndexedDB → `thirdeye` → `kv` → `engagement.capture.<sessionId>`).
3b. **Reload while offline** (production build only, see section 13): the page does not turn into a browser error. It becomes "Engagement client hors ligne" and opens the same capture with your pending entries, the survey and its pictures. Navigating to any other `Engagement client` page offline lands on the same offline page (list of sessions kept on this phone, each with "x en attente d'envoi" and **Ouvrir la saisie**).
4. Switch back online: the entries upload by themselves ("3 saisie(s) envoyée(s).") or press **Envoyer maintenant**; the list empties. Repeating the upload (duplicate it from DevTools → resend) never creates a second answer.
5. Refusals: close the session then keep typing after its end date + 10 min, or edit an entry's survey id in IndexedDB: the entry stays in the list in red ("Refusée : …") and **Supprimer** removes it.
6. With an A/B session each entry is shown a random variant (the queue shows A or B) and the answer is stored on that variant.
7. **Effacer les saisies de cet appareil** (confirmation) clears them. Logging out from this page also wipes them; signing in as another account and opening the page never shows the previous account's entries.

## 11. Roles and isolation spot checks

- Admin / HR / a hired PM without a grant: no data in *Engagement client*; direct URLs like `/app/engagement/enquetes` answer 404.
- A second brand never sees the first one's surveys, offers, sessions, answers, analytics or AI runs (URLs with the other brand's ids answer 404).
- API docs: `http://localhost:3000/api/docs` lists every `/api/engagement/**` route with who may call it.

## 12. Automated checks

```bash
npm test                                                   # unit (the one failing file, agreement.test.ts, needs a blockchain artifact missing from the repo)
docker compose up -d mongo && npm run test:e2e             # includes test/engagement*.e2e.test.ts
npx vitest run --config ./vitest.config.e2e.mts test/engagement-experiment.e2e.test.ts   # one file
```

## 13. Testing offline mode properly (production build)

The service worker only exists in a production build (`register-sw.tsx` removes it in dev), so "offline" cannot be tested on `npm run dev` (port 3000).

```bash
npm run build
COOKIE_SECURE=false PORT=3002 npm start        # http://localhost:3002
```
1. Open `http://localhost:3002`, log in as a brand or promoter. DevTools → Application → **Service workers**: `/sw.js` must say *activated and running*. (If it says *redundant* or errors, that was the install bug fixed in `sw.js`, version `v20`; hard-reload once and, if an old version lingers, click **Unregister** then reload.) Application → **Cache storage** → `thirdeye-shell-v20` must contain `/offline`, `/offline/plans` and `/offline/engagement`.
2. As promoter/brand open a session → **Saisie assistée** once while online (this saves the survey and its pictures on the phone).
3. DevTools → Network → **Offline**, then reload the page. Expected: the "Engagement client hors ligne" page with the capture form. Type answers → "Saisie enregistrée sur l'appareil…". Go back online → they upload.
4. Offline, open any other Engagement page (for example the menu entry): you land on the same offline page; the list shows the session with its pending entries.
5. Other modules' offline pages use the same worker and now install correctly too: visit `/app/campagnes`, `/app/logistique`, `/app/explorer` while online, go offline and reload: each shows its offline copy.
6. Automated check of the worker itself: `npx vitest run test/engagement-sw.test.ts` (runs the real `public/sw.js` in a simulated worker; it fails on the old broken file).
