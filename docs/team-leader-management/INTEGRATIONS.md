# Liens avec les autres modules : ce qu'il reste à faire

Module PM et promoteurs (Oussema). Mise à jour le 7 novembre 2026, après la fusion de la pull request #28 dans `main`
(commit `cde6ec1`) : tout ce qui est dans la partie 1 est dans `main`. Lu aussi : les branches pas encore fusionnées
(`emna`, `rayen`, `feat/engagement-module`). Le recrutement (Oumayma) et la logistique (Saif) sont déjà dans `main`.

Priorités : **haute** = un scénario ne marche pas ou donne un chiffre faux ; **moyenne** = l'app marche mais le lien
manque ; **idée** = un plus, à décider ensemble.

## 0. Où en est chacun (7 novembre 2026)

| Collègue | Branche | Dernier commit | Retard sur `main` | Conflits avec `main` | Points ouverts avec moi |
|---|---|---|---|---|---|
| Oumayma | `oumayma-rh`, déjà dans `main` | `28b0923` | aucun travail en attente | aucun | 3.1 et 3.2 pas faits : la boucle qui crée les missions est toujours dans `main` |
| Emna | `emna`, pas fusionnée | `845d1f6` | 20 commits | 4 fichiers (partie 4) | 3.3 à 3.7 pas faits : ses coûts de promoteurs viennent encore des données d'exemple |
| Rayen | `rayen`, pas fusionnée | `1812f18` | 119 commits | 5 fichiers (partie 4) | 3.8 et 3.9 |
| Jizel | `feat/engagement-module`, pas fusionnée | `fe2f8ac` | 46 commits | 6 fichiers (partie 4) | 3.10 pas fait |
| Saif | `saif`, déjà dans `main` | `a6e3574` | aucun travail en attente | aucun | rien d'obligatoire |

Pour refaire ce tableau : voir la partie 5.

## 1. Déjà fait de mon côté (dans `main`)

- Une mission peut venir d'une **offre d'emploi** du PM : elle prend la **campagne** de l'offre et peut être placée sur un
  **stand réservé** accepté par l'hypermarché (`TeamAssignment.offerId`, `campaignId`, `campaignSpaceId`). Dans
  "Add promoter" : "Use a planning", puis "Booked stand". Le lien est gardé au remplacement, à l'échange de jour et à la
  coupure d'une mission.
- Pour Emna : `src/lib/teams/campaign-figures.ts` donne le coût des promoteurs d'une campagne
  (`promoterCostsForCampaign`) et leurs ventes (`salesForCampaign`). Mode d'emploi en commentaire dans le fichier.
- `src/lib/teams/public.ts` est laissé exactement comme Emna l'a écrit : ce fichier ne crée pas de conflit quand sa
  branche est fusionnée.
- **Jours de travail** : une mission peut ne travailler que certains jours (`TeamAssignment.workDays`, par exemple lundi
  à vendredi, comme `schedule.days` d'une offre). Les autres jours entre ses dates sont des jours de repos : pas de
  pointage, pas d'alerte, pas d'heures, pas d'absence à déclarer, pas de "stand à couvrir", pas sur le Week planner.
  "Use a planning" reprend les jours de l'offre ; le PM les change dans "Add promoter" et "Edit" (avant le début de la
  mission seulement). Le premier et le dernier jour d'une mission sont des jours travaillés ; un remplacement, un échange
  ou une coupure gardent les jours travaillés. Une mission bloque toujours toutes ses dates pour une autre mission.
- Pour Oumayma : `src/lib/teams/staffing.ts`, `staffFromOffer(pm, promoterId, offer)` crée les missions d'un promoteur
  accepté sur une offre : sans ses jours déjà pris **ni ses jours d'indisponibilité**, sur les jours et horaires de
  l'offre, liées à l'offre et à sa campagne, et **tout ou rien** (si une création échoue, rien ne reste). Mode d'emploi en
  commentaire dans le fichier.
- Pour Emna, en plus : `staffingForCampaign(company, campaignId)` dans `campaign-figures.ts` ("3 promoteurs affectés sur
  4 prévus", d'après `needs.promoters.count`).

## 2. À faire de mon côté, avec les autres

Il reste deux idées, qui dépendent du code des collègues :

| # | Avec | Quoi | Pourquoi | Priorité |
|---|---|---|---|---|
| 2.1 | Jizel | Sur la carte de mission du promoteur, montrer la **session d'enquête du jour** de son stand, et préremplir "Shoppers spoken to" de son rapport avec le nombre de réponses | Ses sessions ont déjà `promoterId` et le stand réservé | idée |
| 2.2 | Saif | Sur la carte de mission, un bouton "Confirmer la livraison" qui ouvre la réception du bon (`/reception/<token>`) ; envoyer aussi les alertes de stock du rapport du jour ("low", "out") à la logistique | Le promoteur est sur place ; aujourd'hui seul le PM reçoit l'alerte de stock | idée |

## 3. À faire par les autres, avec moi

### Oumayma (recrutement, `src/lib/applications/service.ts`, `acceptApplication`)

| # | Quoi | Pourquoi | Priorité |
|---|---|---|---|
| 3.1 | Remplacer la boucle qui crée les missions (requête `TeamAssignment`, `freeRanges`, `assign()` par période) par un seul appel : `({ assignmentIds, periods, busy } = await staffFromOffer(actor, String(applicant._id), offer))` (`src/lib/teams/staffing.ts`). Mêmes variables, la suite ne change pas | Aujourd'hui un jour d'indisponibilité fait échouer l'acceptation et laisse en base les missions déjà créées, les missions couvrent aussi le week-end d'une offre du lundi au vendredi, et elles ne sont pas liées à la campagne (Emna ne voit ni leur coût ni leurs ventes). L'appel règle les quatre | haute |
| 3.2 | Donner un magasin à l'offre (ou mieux, un stand réservé : `campaignSpaceId`, passé à `assign()`) | L'offre n'a qu'une ville et un point : la mission créée dit "No store given" et n'apparaît pas sur la carte | moyenne |

### Emna (campagnes et finance, branche `emna`)

| # | Quoi | Pourquoi | Priorité |
|---|---|---|---|
| 3.3 | Dans `src/lib/campaigns/providers.ts`, brancher `PromoterCosts` sur `promoterCostsForCampaign` et `SalesReports` sur `salesForCampaign` (`src/lib/teams/campaign-figures.ts`), à la place des données d'exemple ; si elle veut, afficher `staffingForCampaign` sur sa page campagne | Le budget "promoteurs" et le retour sur investissement deviennent réels | haute |
| 3.4 | Donner un prix aux ventes : `salesForCampaign` donne des **unités**, pas des dinars | Les rapports du jour comptent des unités | haute |
| 3.5 | Au moment de la fusion, garder `src/lib/teams/public.ts` tel quel (c'est son fichier) | Ce fichier ne crée pas de conflit ; ses autres conflits avec `main` sont dans la partie 4 | rappel |
| 3.6 | Option : dans `promoterCount`, ne compter que les comptes actifs (`isActive: true`) | Un compte désactivé ne rejoint plus aucune équipe | moyenne |
| 3.7 | Ajouter la position (lat, lng) du stand dans `CampaignSpace.stand`, avec Rayen qui la connaît (`PromotionSpace`) | La mission sur un stand réservé aurait son épingle sur la carte du PM même si le magasin n'y est pas encore | moyenne |

### Rayen (stands, réservations et studio, branche `rayen`)

| # | Quoi | Pourquoi | Priorité |
|---|---|---|---|
| 3.8 | La position du stand jusqu'à `CampaignSpace` (avec Emna, voir 3.7) | Même raison | moyenne |
| 3.9 | Option : exposer le plan du magasin fait dans le studio pour le plan 3D du PM | Un seul plan par magasin dans l'app | idée |

### Jizel (engagement, branche `feat/engagement-module`)

| # | Quoi | Pourquoi | Priorité |
|---|---|---|---|
| 3.10 | Mettre à jour `src/lib/engagement/adapters.ts` : son commentaire dit que `TeamAssignment` ne connaît pas les réservations, c'est faux maintenant (`campaignSpaceId`) | Elle peut relier une session à la mission du promoteur (même `promoterId`, même stand réservé) | moyenne |

### Saif (logistique)

Rien d'obligatoire. Voir l'idée 2.2.

## 4. À signaler, sans lien avec mon module

- **Emna** : `src/lib/ai/gemini.ts` ligne 159 appelle `jsonIn(...)`, qui n'existe pas : sa branche ne compile pas.
  `@walletconnect/ethereum-provider` est dans son `package.json` : `npm install` après la fusion.
- **Tests en échec dans `main`** : `src/lib/campaigns/agreement.test.ts` cherche un fichier de déploiement blockchain
  absent (`blockchain/ignition/deployments/chain-11155111/...`) ; `test/receipts.e2e.test.ts` reçoit 400 au lieu de 201
  à l'envoi d'un justificatif (7 tests).
- **Conflits avec `main`** : il faut fusionner `main` dans ces branches avant leur pull request. Ils existaient déjà
  avant mes pull requests #26 et #28 (vérifié avec `git merge-tree` sur le `main` d'avant).
  - **Emna** (20 commits de retard) : `messages/en.json`, `messages/fr.json`, `package.json`,
    `src/models/Notification.ts`. Pour `Notification.ts`, garder les deux côtés : les types d'entretien d'Oumayma
    (`INTERVIEW_SCHEDULED`, `INTERVIEW_CANCELLED`, `AI_INTERVIEW_INVITED`, `AI_INTERVIEW_COMPLETED`) et son
    `BUDGET_ALERT`. Mes types (`HOURS_UPDATE`, `SWAP_REQUEST`) se fusionnent sans conflit.
  - **Rayen** (119 commits de retard) : `messages/fr.json`, `package.json`, `package-lock.json`,
    `src/components/app/app-shell.tsx`, `src/app/api/notifications/route.ts`.
  - **Jizel** (46 commits de retard) : `messages/en.json`, `messages/fr.json`, `public/sw.js`, `src/lib/nav.ts`,
    `src/lib/openapi/registry.ts`, `src/components/logistics/qr-camera.tsx`.
  - Dans `messages/*.json`, garder les clés des deux côtés : chaque module a ajouté les siennes.
- **Next.js 16.4.0** : le serveur signale une faille connue. La mise à jour concerne tout le projet : à décider en équipe.

## 5. Vérifier une fusion sans rien toucher

```bash
git fetch --all
git merge-tree --write-tree --name-only origin/main origin/emna
```

La commande affiche les fichiers en conflit (lignes `CONFLICT`) sans modifier la copie de travail.

Le retard d'une branche sur `main` (nombre de commits de `main` qu'elle n'a pas) :

```bash
git rev-list --count origin/emna..origin/main
```
