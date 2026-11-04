# Session du 25 octobre au 3 novembre 2026 : PWA hors ligne, candidatures, intégration et entretiens en ligne

Suite du [journal du 22 au 25 octobre](README-session-2026-10-22.md). Cette session prépare l'évaluation du projet
(PWA hors ligne, installable, mobile first, CRUD et IA), corrige le traitement des candidatures, intègre deux fois le
travail de l'équipe depuis `main`, et ajoute l'**entretien en ligne** entre les RH et les chefs de projet candidats,
avec un vrai lien **Google Meet**.

Branche : `oumayma-rh`. Pull request fusionnée dans `main` : `hafsioussema/thirdeye-pwa#17`.

## Sommaire

1. [Notifications des agents](#1-notifications-des-agents)
2. [Mode hors ligne de l'agent](#2-mode-hors-ligne-de-lagent)
3. [Offres d'emploi](#3-offres-demploi)
4. [Traitement des candidatures](#4-traitement-des-candidatures)
5. [Intégration avec le travail de l'équipe](#5-intégration-avec-le-travail-de-léquipe)
6. [Entretien en ligne RH et chef de projet](#6-entretien-en-ligne-rh-et-chef-de-projet)
7. [Lancer et tester](#7-lancer-et-tester)
8. [Liste des commits](#8-liste-des-commits)
9. [Tests et points ouverts](#9-tests-et-points-ouverts)
10. [Suite du 4 novembre : entretien vidéo avec l'IA](#10-suite-du-4-novembre--entretien-vidéo-avec-lia)

---

## 1. Notifications des agents

- **Rappel la veille d'une mission** : quand l'agent lit ses notifications, l'application crée un rappel pour chaque
  affectation qui commence demain (ou aujourd'hui s'il n'a pas ouvert l'application la veille). Pas de tâche
  planifiée : l'index unique `(userId, applicationId, type)` garantit un seul rappel par affectation.
- **Évaluation reçue** : l'agent est prévenu quand le chef de projet évalue une de ses missions.
- Fichiers : `src/lib/notifications/service.ts`, `src/models/Notification.ts` (types `MISSION_REMINDER`,
  `EVALUATION_RECEIVED`).

## 2. Mode hors ligne de l'agent

Trois pages restent lisibles sans réseau pour l'agent terrain (`SALES_PROMOTER`), en lecture seule, telles qu'il les
a vues la dernière fois : **Offres d'emploi disponibles**, **Mes candidatures** et **Profil**.

| Élément | Rôle | Fichier |
|---|---|---|
| Service worker | Pages en *network first* avec copie de secours, fichiers du build en *cache first*, jamais `/api/*` | `public/sw.js` |
| Enregistrement des pages | L'application demande au service worker de télécharger les 3 pages (au plus toutes les 30 s) | `src/lib/offline/cache.ts` (`saveOfflinePages`), `src/components/app/app-shell.tsx` |
| Données | Offres et candidatures gardées dans IndexedDB, relues si l'API ne répond pas | `src/lib/offline/cache.ts` (`offlineCache`) |
| Déconnexion | Supprime les pages enregistrées et vide IndexedDB ; un compteur `generation` empêche un enregistrement en cours de remettre une page | `clearOfflineData()`, `public/sw.js` |

**Problèmes corrigés pendant la session :**

- Le cache ne reconnaissait pas les noms des fichiers de production (`0-i6gxzfvo7jm.js`) : corrigé dans `isImmutable`.
- **Navigation par le menu** : les liens Next.js ne chargent que des données (RSC), le service worker ne voyait donc
  jamais passer Profil ni Mes candidatures. Le téléphone affichait une page blanche hors ligne. Corrigé par
  `saveOfflinePages()`.
- **`npm start`** : le serveur standalone ne contenait ni `public/` ni `.next/static` (CSS, JS et `sw.js` en 404), et
  ne lisait pas `.env.local`. Le script copie maintenant ces dossiers et charge `.env.local`.

**Conditions :** version de production (`npm run build` puis `npm start`) et contexte sécurisé (`localhost` ou HTTPS).
Sur un téléphone, `http://192.168…` est refusé par Chrome : passer par un câble USB (`adb reverse`) ou une adresse HTTPS.

## 3. Offres d'emploi

- **Suppression d'un brouillon** par son auteur (`DELETE /api/offers/[id]`, `deleteOffer`).
- **Espace RH** : la section offres est retirée du tableau de bord RH.
- **Pages du chef de projet** : retrait du bouton « My applications » et du bloc « Opportunities for me » ; lien
  « Retour » sur la page des candidatures d'une offre.
- **Vocabulaire** : « Offer » devient « Job offer » et « Offre » devient « Offre d'emploi » dans le menu, les titres,
  les boutons et les états vides (traductions FR et EN).
- **Ordre des listes** (4 novembre) : les offres d'emploi s'affichent de la plus récente à la plus ancienne, pour
  l'agent (« Offres d'emploi disponibles ») comme pour le chef de projet (« My job offers »), page après page. Tri
  par date de création (`_id` décroissant), testé dans `test/offers.e2e.test.ts`.

## 4. Traitement des candidatures

- **Acceptation sur les seuls jours libres** : un agent déjà affecté sur une partie de la période peut être accepté.
  `freeRanges()` (`src/lib/teams/days.ts`) calcule les jours libres, une affectation est créée par plage, et le chef de
  projet voit un message précis (accepté, accepté en partie, aucun jour libre).
- **Codes de réponse** : `OFFER_FILLED`, `OFFER_NOT_OPEN`, `ASSIGNMENT_CONFLICT` et `INVALID_STATUS` donnent chacun un
  message clair. La création d'une candidature renvoie bien `201`.
- **Alertes au centre de l'écran** : le résultat d'une action et la confirmation « Accept » / « Reject » s'affichent dans
  une fenêtre centrée (focus sur le bouton, Échap pour fermer), à la place de la bannière en haut de liste et de la boîte
  native du navigateur. Fichier : `src/components/recruitment/offer-applications-list.tsx`.

## 5. Intégration avec le travail de l'équipe

| Étape | Conflits | Résolution |
|---|---|---|
| Merge de `main` (`a5cf6c2`) | 9 : `sw.js`, `app-shell.tsx`, `profile-form.tsx`, `registry.ts`, messages, `package.json`, lockfile, `pwa.test.ts` | Les deux côtés gardés ; service worker commun (plans, logistique et pages agent) |
| Merge de `main` après la logistique (`f80e0c2`) | 3 : `sw.js`, `.env.example`, `src/lib/env.ts` | Cartes hors ligne et pages livraison (Saif) plus pages agent ; clés Groq et Gemini gardées |
| PR #17 fusionnée dans `main` (`927d716`) | Aucun | Le check Vercel échoue : l'auteur doit être membre du projet Vercel de l'équipe, ce n'est pas lié au code |
| Mise à jour depuis `main` (`1eae9df`) | Aucun | 35 commits de l'équipe (campagnes, stores), avance rapide |

## 6. Entretien en ligne RH et chef de projet

### Objectif

Avant d'embaucher un chef de projet candidat, les RH peuvent lui faire passer un entretien en visioconférence. Le
candidat reçoit le lien et la date sans quitter l'application.

### Parcours

1. **RH**, page **Candidatures** : sur la carte d'un chef de projet pas encore embauché, **« Planifier un entretien »**.
   La fenêtre demande la date et l'heure, la durée (15 à 90 min), un lien facultatif et un message au candidat.
2. L'application crée le lien :
   - lien collé par les RH (Teams, Zoom, Meet…) : gardé tel quel ;
   - sinon, si Google est configuré : **événement Google Agenda avec un lien Google Meet**, et Google envoie
     l'**invitation par e-mail** au candidat ;
   - sinon : une salle **Jitsi Meet** (gratuite, sans compte).
3. Le candidat reçoit une **notification** et voit, en haut de sa page `/profil`, la carte **« Votre entretien en
   ligne »** : date, durée, nom du RH, message et bouton **« Rejoindre l'entretien »**.
4. Les RH peuvent **Déplacer**, **Marquer comme fait** ou **Annuler** l'entretien. L'événement Google est déplacé ou
   supprimé et Google prévient le candidat par e-mail. La notification est réécrite, sans doublon.

### Entité `Interview` (`src/models/Interview.ts`)

| Champ | Type | Règle |
|---|---|---|
| `candidateId` | référence `User` | chef de projet candidat |
| `hrId` | référence `User` | RH qui a planifié |
| `scheduledAt` | date | à venir, dans l'année |
| `durationMinutes` | nombre | de 15 à 180 |
| `meetUrl` | texte | `https://` uniquement, 300 caractères max |
| `provider` | `GOOGLE_MEET` / `JITSI` / `CUSTOM` | origine du lien |
| `googleEventId` | texte | événement Google à déplacer ou supprimer |
| `note` | texte | 500 caractères max |
| `status` | `SCHEDULED` / `DONE` / `CANCELLED` | par défaut `SCHEDULED` |

Index : `(candidateId, scheduledAt)` et `(hrId, scheduledAt)`. Deux types de notification ajoutés :
`INTERVIEW_SCHEDULED` et `INTERVIEW_CANCELLED`.

### API

| Méthode | Route | Accès | Rôle |
|---|---|---|---|
| `POST` | `/api/interviews` | RH | Planifier (201) |
| `GET` | `/api/interviews?candidateId=` | RH | Lister |
| `PATCH` | `/api/interviews/[id]` | RH | Déplacer, modifier, clôturer ou annuler |
| `GET` | `/api/interviews/me` | chef de projet, même non embauché (`allowRestricted`) | Mes entretiens à venir |

### Règles métier

- Seul un chef de projet **actif et pas encore embauché** peut être convoqué : 404 pour un agent ou un inconnu, 409
  `ALREADY_HIRED` s'il est déjà embauché.
- Date dans le passé : 400 `INTERVIEW_IN_PAST` ; à plus d'un an : 400 `INTERVIEW_TOO_FAR`.
- Un lien collé doit commencer par `https://` (un lien `javascript:` est refusé).
- Un entretien fait ou annulé ne change plus : 409 `INTERVIEW_CLOSED`. La mise à jour est gardée par le statut, pour
  que deux RH ne le clôturent pas en même temps.
- Si Google ne répond pas, l'entretien est quand même créé avec une salle Jitsi ; une erreur Google au déplacement ou à
  l'annulation est journalisée sans annuler la modification.

### Google Meet

Un lien Meet ne peut pas être inventé : Google le crée avec l'événement (`conferenceData`). L'appel passe par l'API
REST Google Calendar, sans SDK (`src/lib/interviews/google-meet.ts`).

**Configuration, une seule fois :**

1. Google Cloud Console : un projet, **Google Calendar API** activée, écran de consentement **Externe** avec son
   adresse Gmail en utilisateur test, puis un **ID client OAuth** de type **Application de bureau**.
2. Dans `.env.local` : `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET`.
3. `npm run google:auth` : le navigateur s'ouvre, on accepte l'accès à l'agenda, et le terminal affiche
   `GOOGLE_REFRESH_TOKEN=…` à ajouter dans `.env.local`.
4. Relancer l'application. La fenêtre de planification indique alors qu'un lien Google Meet sera créé.

**À savoir :**

- En mode **Test** de l'écran de consentement, l'accès expire après **7 jours** : relancer `npm run google:auth`
  avant une démonstration. Publier l'application demande une page d'accueil et un domaine vérifiés.
- Tous les événements sont créés depuis **un seul compte Google** (celui connecté). Le candidat n'a pas besoin d'être
  utilisateur test pour recevoir l'invitation.
- Les clés restent dans `.env.local`, ignoré par Git. `.env.example` documente les variables.

### Fichiers

| Rôle | Fichier |
|---|---|
| Entité | `src/models/Interview.ts` |
| Validation (Zod) | `src/lib/interviews/schemas.ts` |
| Règles métier et notifications | `src/lib/interviews/service.ts` |
| Google Agenda et Meet | `src/lib/interviews/google-meet.ts` |
| Routes | `src/app/api/interviews/route.ts`, `[id]/route.ts`, `me/route.ts` |
| Écran RH | `src/components/interviews/hr-interview-panel.tsx`, `src/components/app/hr-candidate-dashboard.tsx` |
| Carte du candidat | `src/components/interviews/my-interview-card.tsx`, `src/app/profil/page.tsx` |
| Script de connexion Google | `scripts/google-auth.mjs` (`npm run google:auth`) |
| Configuration | `src/lib/env.ts`, `.env.example` |
| Documentation API | `src/lib/openapi/registry.ts` |
| Traductions | `messages/fr.json`, `messages/en.json` (`App.interviews`) |

### Tests

- `test/interviews.e2e.test.ts` (6 tests) : parcours complet avec lien Jitsi et notification, lien collé gardé et liens
  refusés, dates interdites, seuls les chefs de projet candidats, droits (chef de projet embauché, chef de projet non
  embauché, agent, non connecté), déplacement puis annulation.
- `src/lib/interviews/google-meet.test.ts` (5 tests, Google simulé) : activation selon les clés, création de l'événement
  avec Meet et invité, erreur sans lien Meet, déplacement et suppression, suppression d'un événement déjà supprimé.
- Vérifié à la main : planification par les RH, badge **Google Meet**, événement dans Google Agenda et invitation reçue
  dans Gmail par le candidat.

## 7. Lancer et tester

```bash
cd "/Users/oumaymaayed/next project/thirdeye-pwa"
docker compose up -d mongo           # MongoDB (Docker Desktop lancé)
npm run dev                          # développement, http://localhost:3001
npm run build && PORT=3002 COOKIE_SECURE=false npm start   # production et hors ligne, http://localhost:3002
```

- Le port 3000 est pris par l'image Docker de l'application ; ne lancer qu'un serveur à la fois (ils partagent `.next`).
- Comptes : agent et chef de projet par `/inscription` ; RH créé par l'admin dans **Utilisateurs**.
- Tests : `npm test`, `npm run test:e2e`, ou seulement l'entretien :
  `npx vitest run --config ./vitest.config.e2e.mts test/interviews.e2e.test.ts`.

## 8. Liste des commits

| Commit | Description |
|---|---|
| `d1ed0f1` | Badge « Niveau insuffisant » avant de postuler |
| `a4bc35e` | Évaluation des agents par le chef de projet et progression de niveau |
| `03f2472` | Notifications : rappel la veille d'une mission, évaluation reçue |
| `dda784a` | Documentation du module : captures retirées, 12 fichiers regroupés en 5 |
| `12da9e8` | Pages clés de l'agent hors ligne, cache du service worker corrigé |
| `41b9562` | Suppression d'un brouillon d'offre par son auteur |
| `b890535` | Section offres retirée de l'espace RH |
| `5ff7154` | Pages des offres du chef de projet simplifiées |
| `c19130f` | Acceptation d'un agent sur ses seuls jours libres |
| `a7bf7db` | Alertes et confirmations des candidatures au centre de l'écran |
| `a5cf6c2` | Merge de `main` dans `oumayma-rh` (9 conflits) |
| `8a0cb61` | `npm start` sert les fichiers statiques et le service worker |
| `77f8096` | Pages agent enregistrées même après une navigation par le menu |
| `f80e0c2` | Merge de `main` (logistique lots 2 et 4) dans `oumayma-rh` (3 conflits) |
| `927d716` | Fusion de la PR #17 dans `main` |
| `e3c10df` | Entretien en ligne RH et chef de projet, Google Meet, `npm start` avec `.env.local` |

## 9. Tests et points ouverts

- `npm run typecheck` passe. `npm test` : 513 tests passent ; `npm run test:e2e` : les tests du module passent.
- **Échecs venant de `main`** (module campagnes) : `src/lib/campaigns/agreement.test.ts` et 7 tests de
  `test/receipts.e2e.test.ts` échouent, faute du fichier généré
  `blockchain/ignition/deployments/chain-11155111/artifacts/BookingContractModule#BookingContract.json`. Ils échouent
  aussi sans les changements de cette branche.
- **Lint** : 4 erreurs déjà présentes dans le code RH, inchangées.
- **Check Vercel** des pull requests : l'auteur des commits doit être ajouté au projet Vercel de l'équipe.
- **Next.js** : la mise à jour de sécurité 16.4.0 vers 16.4.3 reste à faire.
- **Suite proposée** : entretien en ligne entre le chef de projet et l'agent (sur une candidature présélectionnée), en
  réutilisant l'entité `Interview` avec un champ `interviewerId` et un lien vers la candidature.
- Base locale : les utilisateurs chefs de projet, agents et RH et leurs offres ont été supprimés le 3 novembre pour
  refaire les tests (sauvegarde prise avant) ; cela ne touche que la base Docker locale.

## 10. Suite du 4 novembre : entretien vidéo avec l'IA

Travail ajouté après cette session, documenté en détail dans [Entretien vidéo avec l'IA](entretien-video-ia.md) :

- le chef de projet prépare un entretien vidéo sur une candidature : l'IA (Groq) écrit 3 questions à partir de
  l'offre, qu'il **relit, modifie, complète ou retire** avant de les envoyer ;
- l'agent répond **en vidéo** depuis « Mes candidatures » : question écrite et lue à voix haute, 60 s de réflexion,
  2 min de réponse filmée, une seule tentative, la question restant affichée à côté de la caméra ;
- les réponses sont transcrites (Groq Whisper) et analysées par l'IA (note, critères, points forts, questions pour
  l'entretien humain) ; le chef de projet regarde les vidéos et décide ;
- solution gratuite et compatible Vercel (vidéo d'environ 2,9 Mo pour 2 minutes, stockée dans MongoDB GridFS) ;
- l'entretien se passe en français ;
- 6 tests e2e et 4 tests unitaires.

Les offres d'emploi sont aussi triées de la plus récente à la plus ancienne (voir [Offres d'emploi](#3-offres-demploi)).

