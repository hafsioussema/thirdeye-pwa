# Session du 22 et 23 octobre 2026 : onboarding des agents, CV et équipes

Ce document résume le travail réalisé sur la branche `oumayma-rh` pendant cette session : intégration de `main`,
accès direct des agents terrain, import de CV, page profil, offres et constitution des équipes.

Tous les commits sont poussés sur `origin/oumayma-rh` (pull request vers `main`).

## Sommaire

1. [Intégration de main dans oumayma-rh](#1-intégration-de-main-dans-oumayma-rh)
2. [Accès direct des agents terrain (sans validation RH)](#2-accès-direct-des-agents-terrain-sans-validation-rh)
3. [Onboarding obligatoire : CV ou saisie manuelle](#3-onboarding-obligatoire--cv-ou-saisie-manuelle)
4. [Extraction de CV (dans Next, sans service Python)](#4-extraction-de-cv-dans-next-sans-service-python)
5. [Page « Mon profil » de l'agent](#5-page--mon-profil--de-lagent)
6. [Offres disponibles](#6-offres-disponibles)
7. [Formulaire d'offre du chef de projet](#7-formulaire-doffre-du-chef-de-projet)
8. [Profil d'un promoteur avant de l'ajouter à l'équipe](#8-profil-dun-promoteur-avant-de-lajouter-à-léquipe)
9. [Corrections techniques](#9-corrections-techniques)
10. [Liste des commits](#10-liste-des-commits)
11. [Tests et points ouverts](#11-tests-et-points-ouverts)

---

## 1. Intégration de main dans oumayma-rh

La pull request `oumayma-rh` → `main` avait 30 fichiers en conflit.

- Le travail local non commité (notifications, mode hors ligne, extraction de CV, tableau de bord RH) a d'abord été
  commité (`5c2be6c`).
- **20 fichiers** du module Équipes étaient des copies plus anciennes de `main` (commit « integration ») : on a gardé
  la version de `main`.
- **Fichiers modifiés des deux côtés** : fusion en gardant les deux apports (`registry.ts`, `package.json`,
  `nav.ts`, `app-shell.tsx`, `layout.tsx`, `messages/*.json` fusionnés clé par clé).
- `store-map.tsx` : version de `main`, qui corrige le même problème que nos protections locales.

Résultat : la branche fusionne sans conflit avec `main`.

## 2. Accès direct des agents terrain (sans validation RH)

| Rôle | Avant | Maintenant |
|------|-------|------------|
| Agent terrain (`SALES_PROMOTER`) | attendait l'embauche par la RH | accès direct dès l'inscription |
| Chef de projet (`PROJECT_MANAGER`) | attendait l'embauche par la RH | inchangé, attend toujours la RH |

- Nouvelles constantes dans `src/lib/auth/roles.ts` : `HIRE_ROLES` (rôles qui attendent la RH), `isHiredUser`,
  `HIRED_FILTER`.
- À l'inscription, un agent reçoit `hiredAt` tout de suite. Les agents créés avant ce changement sont aussi considérés
  comme embauchés, sans migration de la base.
- La RH ne peut plus « embaucher » un agent (`PATCH /api/users/:id/hire` est réservé aux chefs de projet).
- Tous les agents actifs peuvent être affectés à une équipe et proposés sur les offres.
- Tableau de bord RH : la carte agents compte les agents actifs (« Accès direct, sans validation »).

## 3. Onboarding obligatoire : CV ou saisie manuelle

Après l'inscription, l'agent arrive sur `/profil` et choisit entre deux options :

1. **Importer mon CV PDF** : extraction automatique (voir §4), puis vérification du formulaire pré-rempli.
2. **Remplir manuellement** : formulaire guidé.

```mermaid
flowchart LR
    I[Inscription agent] --> P["/profil : 2 options"]
    P -->|CV PDF| X[Extraction] --> F[Formulaire pré-rempli]
    P -->|Manuel| F
    F --> S[Profil enregistré] --> O[Offres disponibles]
```

- Un profil est **complet** avec : téléphone (8 chiffres ou plus), ville, présentation de 20 caractères ou plus et au
  moins une compétence (`isProfileComplete` dans `src/lib/profiles/service.ts`).
- Tant qu'il n'est pas complet, le layout `/app` renvoie l'agent vers `/profil`.
- Écran final pour l'agent : « Statut : Profil complété » et bouton « Accéder à mon espace ». Les chefs de projet
  gardent l'écran « En cours de validation RH ».
- Après connexion, l'agent arrive sur **Offres disponibles** (`/app/missions/disponibles`) au lieu de Missions.
- Interface de l'assistant corrigée : cartes qui ne débordent plus, compteurs et noms de compétences lisibles sur
  mobile, boutons empilés proprement.

## 4. Extraction de CV (dans Next, sans service Python)

L'extraction a d'abord tourné dans un micro-service Python (FastAPI + `pdfplumber`), parce que la lecture des PDF dans
Next plantait sur le *Web Worker* de pdf.js. Elle est maintenant **entièrement dans Next** et le projet Python est
supprimé.

```mermaid
flowchart LR
    B[Navigateur] -->|PDF| N["Next : /api/profiles/extract-cv"]
    N --> T["unpdf : texte, une ligne par ligne du PDF"]
    T --> R["Règles : nom, téléphone, ville, bio, compétences"]
    R -->|compétences MongoDB, ville tunisienne, bio IA| B
```

- **Lecture du PDF** : `src/lib/cv/pdf-text.ts`, avec `unpdf` (pdf.js sans worker, prévu pour les serveurs). Les lignes
  sont reconstruites à partir de la position du texte, comme le faisait `pdfplumber`.
- **Règles** : `src/lib/cv/extract.ts`, portage à l'identique de l'ancien `main.py` (regex et dictionnaires, liste
  fermée de 25 compétences, villes tunisiennes, sans IA).
- **Comparaison avant suppression** : sur 47 vrais CV, nom, téléphone, ville et compétences sont identiques à 100 %.
  La seule bio différente est mieux lue par `unpdf` (`pdfplumber` collait les mots), et les puces sortent en `•` au
  lieu de `(cid:127)`.
- **Tests** : `src/lib/cv/extract.test.ts` (règles) et `src/lib/cv/pdf-text.test.ts` (vrai PDF fictif
  `test/fixtures/cv-sample.pdf`, même résultat que Python).
- **Erreurs** : 400 si le PDF est illisible, 422 s'il est scanné (moins de 30 caractères de texte).
- Next associe toujours les compétences aux `Skill` MongoDB, ne garde que les villes tunisiennes et peut rédiger la
  bio avec une clé Groq (`GROQ_API_KEY`, sinon une bio par règles).
- Plus de service `cv-extractor` dans `docker-compose.yml`, plus de `CV_EXTRACTOR_URL` : `npm run dev` suffit.

## 5. Page « Mon profil » de l'agent

Nouvelle page `/app/profil` dans l'espace de l'agent (lien « Mon profil » du menu).

- Affichage : identité, niveau de carrière, coordonnées, présentation, compétences par catégorie et activité
  (missions, heures, note, fiabilité).
- **Modifier mon profil** ouvre le formulaire pré-rempli (ou un nouvel import de CV) et enregistre sur place.
- Un agent dont le profil est complet qui ouvre `/profil` est redirigé vers cette page.

Fichiers : `src/app/(app)/app/profil/page.tsx`, `src/components/profile/agent-profile.tsx`.

## 6. Offres disponibles

- Barre de filtres corrigée : champs alignés à la même hauteur, plus de chevauchement, libellés courts, 2 colonnes
  sauf sur très grand écran.
- Menu : une seule entrée active par page (avant, « Offres disponibles » et « Missions » s'allumaient ensemble).
- Badge **« Déjà postulé »** à côté de « Ouverte ».
- Filtre **Toutes / Postulées / Pas encore postulées** avec compteurs, appliqué immédiatement.

## 7. Formulaire d'offre du chef de projet

- Dès que la date de début et la date de fin sont choisies, **les jours de travail de la période sont cochés**
  (les 7 jours à partir d'une semaine). Le PM décoche les jours à retirer.
- Quitter un champ date ne recoche pas les jours décochés : le calcul ne se refait que si la période change.
- Enregistrer sans aucun jour, ou avec une fin avant le début, signale le champ en rouge et fait défiler la page
  jusqu'à lui. Les erreurs du serveur s'affichent sous le champ concerné au lieu d'un message général.

## 8. Profil d'un promoteur avant de l'ajouter à l'équipe

Dans « Add a promoter » (espace PM) :

- Bouton **Profile** sur chaque promoteur : son profil s'ouvre dans la fenêtre, avec **Select** et
  **Back to the list**.
- Les listes affichent les compétences du profil (avant : « No skills listed » à tort).

Règles d'accès (`src/lib/profiles/scope.ts`) :

| Qui | Profils visibles | Téléphone et e-mail |
|-----|------------------|---------------------|
| Chef de projet | candidats à ses offres et tous les agents terrain actifs | seulement si candidature acceptée ou promoteur dans son équipe en ce moment |
| RH | rôles terrain | oui |
| Admin | tous | oui |

## 9. Corrections techniques

- **Service worker** (`public/sw.js`, `src/components/pwa/register-sw.tsx`) : il ne met plus en cache que les
  fichiers de production à empreinte. En dev, un service worker laissé par une version Docker de production est
  supprimé avec ses caches. Cela corrige l'erreur d'hydratation où Chrome exécutait un ancien JavaScript.
- Fenêtre « Add a promoter » sur mobile : plus de débordement à droite, noms longs tronqués.

## 10. Liste des commits

| Commit | Description |
|--------|-------------|
| `5c2be6c` | Travail RH local : notifications, mode hors ligne, extraction de CV, tableau de bord RH |
| `b06dd56` | Fusion de `main` dans `oumayma-rh` (30 conflits résolus) |
| `eabe3a4` | Accès direct des agents terrain, sans validation RH |
| `410646f` | Assistant de profil, filtres des offres et service worker |
| `e8c2bf3` | Service d'extraction de CV dans le projet |
| `22d8f27` | Profil obligatoire, arrivée sur les offres |
| `345b68d` | Page « Mon profil » modifiable |
| `31f8d78` | Badge « Déjà postulé » et filtre par candidature |
| `ace7d6e` | Jours de travail cochés depuis les dates, erreurs sur le bon champ |
| `f184aae` | Profil d'un promoteur dans « Add a promoter » |

## 11. Tests et points ouverts

- `npm run typecheck` et `npm test` (218 tests) passent.
- `npm run test:e2e` : 101 sur 103. Nouveaux tests : inscription d'un agent, ancien agent sans `hiredAt`,
  profil complet, lecture d'un profil promoteur par un PM.
- **Échecs déjà présents avant la session** : 2 tests dans `test/applications.e2e.test.ts` (doublon de candidature,
  acceptation concurrente).
- **Lint** : 4 erreurs déjà présentes dans le code RH (`setState` dans un effet dans `offline-banner.tsx`,
  `my-applications.tsx`, `offer-list.tsx`, et un `'` non échappé).
- **À surveiller** : beaucoup d'appels répétés à `/api/notifications` depuis le menu, possible boucle.
- Le dossier `python-cv-extractor` d'origine (à côté de `thirdeye-pwa`, hors du dépôt) n'est plus utilisé.
