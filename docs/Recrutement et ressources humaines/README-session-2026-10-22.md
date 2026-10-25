# Session du 22 au 25 octobre 2026 : onboarding, CV, offres, équipes et progression des agents

Ce document résume tout le travail réalisé sur la branche `oumayma-rh` pendant cette conversation : intégration de
`main`, accès des agents et des chefs de projet, import de CV (passé de Python à Next), page profil, offres,
constitution des équipes, et évaluations qui font progresser le niveau des agents.

Les commits sont poussés sur `origin/oumayma-rh` (pull request vers `main`), sauf les deux derniers chantiers indiqués
« à committer » dans la liste des commits.

## Sommaire

1. [Intégration de main dans oumayma-rh](#1-intégration-de-main-dans-oumayma-rh)
2. [Accès des agents terrain et des chefs de projet](#2-accès-des-agents-terrain-et-des-chefs-de-projet)
3. [Onboarding obligatoire de l'agent : CV ou saisie manuelle](#3-onboarding-obligatoire-de-lagent--cv-ou-saisie-manuelle)
4. [Extraction de CV (dans Next, sans service Python)](#4-extraction-de-cv-dans-next-sans-service-python)
5. [Page « Mon profil » de l'agent](#5-page--mon-profil--de-lagent)
6. [Offres disponibles](#6-offres-disponibles)
7. [Formulaire d'offre du chef de projet](#7-formulaire-doffre-du-chef-de-projet)
8. [Profil d'un promoteur avant de l'ajouter à l'équipe](#8-profil-dun-promoteur-avant-de-lajouter-à-léquipe)
9. [Évaluations et progression de niveau des agents](#9-évaluations-et-progression-de-niveau-des-agents)
10. [Corrections techniques](#10-corrections-techniques)
11. [Liste des commits](#11-liste-des-commits)
12. [Tests et points ouverts](#12-tests-et-points-ouverts)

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

## 2. Accès des agents terrain et des chefs de projet

| Rôle | Avant | Maintenant |
|------|-------|------------|
| Agent terrain (`SALES_PROMOTER`) | attendait l'embauche par la RH | accès direct dès l'inscription, une fois son profil complété (§3) |
| Chef de projet (`PROJECT_MANAGER`) | voyait un tableau de bord d'exemple sans être embauché | **aucun accès à `/app` tant que la RH ne l'a pas embauché** |

**Agents terrain**

- Nouvelles constantes dans `src/lib/auth/roles.ts` : `HIRE_ROLES` (rôles qui attendent la RH), `isHiredUser`,
  `HIRED_FILTER`.
- À l'inscription, un agent reçoit `hiredAt` tout de suite. Les agents créés avant ce changement sont aussi considérés
  comme embauchés, sans migration de la base.
- La RH ne peut plus « embaucher » un agent (`PATCH /api/users/:id/hire` est réservé aux chefs de projet).
- Tous les agents actifs peuvent être affectés à une équipe et proposés sur les offres.
- Tableau de bord RH : la carte agents compte les agents actifs (« Accès direct, sans validation »).

**Chefs de projet en attente**

- Le layout `/app` renvoie vers `/profil` tout compte pas encore embauché.
- Un chef de projet qui a déjà rempli son profil arrive directement sur l'écran **« Statut : En cours de validation
  RH »**, avec le récapitulatif de son dossier, « Modifier mes informations » et **« Actualiser mon statut »** (qui
  ouvre son espace dès que la RH l'a embauché). Le bouton « Voir mon tableau de bord » n'existe plus pour lui.

## 3. Onboarding obligatoire de l'agent : CV ou saisie manuelle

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
- Écran final pour l'agent : « Statut : Profil complété » et bouton « Accéder à mon espace ».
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

- **Lecture du PDF** : `src/lib/cv/pdf-text.ts`, avec `unpdf` 1.8.1 (pdf.js sans worker, prévu pour les serveurs).
  Les lignes sont reconstruites à partir de la position du texte, comme le faisait `pdfplumber`.
- **Règles** : `src/lib/cv/extract.ts`, portage à l'identique de l'ancien `main.py` (regex et dictionnaires, liste
  fermée de 25 compétences, villes tunisiennes, sans IA).
- **Comparaison avant suppression** : sur 47 vrais CV, nom, téléphone, ville et compétences sont identiques à 100 %.
  La seule bio différente est mieux lue par `unpdf` (`pdfplumber` collait les mots), et les puces sortent en `•` au
  lieu de `(cid:127)`.
- **Bio à la première personne** : la bio rédigée par l'IA (Groq) parle au nom de l'agent (« Je suis étudiante… »,
  « J'ai réalisé… »), en gardant le genre indiqué par le CV. Une réponse à la troisième personne (« elle a
  réalisé… ») est écartée au profit de la présentation du CV ou d'une bio par règles, elles aussi en « je ».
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
- **Prochain niveau** : ce qu'il manque pour le niveau suivant, critère par critère (voir §9).
- **Modifier mon profil** ouvre le formulaire pré-rempli (ou un nouvel import de CV) et enregistre sur place.
- Un agent dont le profil est complet qui ouvre `/profil` est redirigé vers cette page.

Fichiers : `src/app/(app)/app/profil/page.tsx`, `src/components/profile/agent-profile.tsx`.

## 6. Offres disponibles

- Barre de filtres corrigée : champs alignés à la même hauteur, plus de chevauchement, libellés courts, 2 colonnes
  sauf sur très grand écran.
- Menu : une seule entrée active par page (avant, « Offres disponibles » et « Missions » s'allumaient ensemble).
- Badge **« Déjà postulé »** à côté de « Ouverte ».
- Filtre **Toutes / Postulées / Pas encore postulées** avec compteurs, appliqué immédiatement.
- **Niveau requis** : « Niveau requis : Confirmé » sous la ville pour toute offre au-dessus de Débutant. Si le niveau
  de l'agent ne suffit pas, badge **« Niveau insuffisant »**, bouton « Postuler » désactivé et explication (« Cette
  offre demande le niveau Confirmé ; votre niveau actuel est Débutant… »).
- **Message de refus précis** : « Candidature refusée : cette offre demande le niveau Confirmé et votre niveau actuel
  est Débutant » ou « …réservée à un autre rôle », au lieu de « Vous ne remplissez pas les critères ».

## 7. Formulaire d'offre du chef de projet

**Jours de travail**

- Dès que la date de début et la date de fin sont choisies, **les jours de la période sont cochés** (les 7 jours à
  partir d'une semaine). Le PM décoche les jours à retirer.
- Quitter un champ date ne recoche pas les jours décochés : le calcul ne se refait que si la période change.
- Enregistrer sans aucun jour signale l'encadré en rouge et fait défiler la page jusqu'à lui.

**Contrôle des dates** (mêmes règles dans le formulaire et dans l'API, `src/lib/offers/dates.ts`)

| Champ | Règle |
|-------|-------|
| Start date | obligatoire, pas dans le passé, dans les 12 prochains mois (attrape une faute de frappe comme 2062) |
| End date | obligatoire, le jour du début ou après |
| Période | 1 an au maximum (`OFFER_MAX_DAYS`) |

- L'erreur s'affiche dès qu'on change une date, sous le bon champ ; le calendrier n'autorise que les jours valides.
- En modification, une date de début déjà enregistrée n'est pas revérifiée tant qu'on ne la change pas.
- Les erreurs du serveur s'affichent sous le champ concerné au lieu d'un message général.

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

## 9. Évaluations et progression de niveau des agents

Avant cette session, les règles de niveau existaient (`src/lib/career/levels.ts`) mais rien ne les appliquait : tout
agent restait « Débutant » et ne pouvait jamais postuler aux offres « Confirmé » ou « Senior ». C'était l'étape T10
« Évaluations et notes » du module 3.

```mermaid
flowchart LR
    A[Affectation terminée] --> E["Le PM évalue : note, présence, ponctualité, incidents, heures"]
    E --> S[Statistiques recalculées]
    S --> L[Niveau recalculé]
    L --> P["Mon profil : prochain niveau"]
    L --> O["Offres : niveau requis"]
```

**Côté chef de projet** (page Teams, section « Past ») :

- Bouton **Evaluate** sur chaque affectation terminée : note de 1 à 5 étoiles, « Did they come? », ponctualité,
  incidents, heures (pré-remplies à 8 h par jour), commentaire.
- La carte affiche ensuite **« Rated 4/5 »** (ou **« No show »**). Une seule évaluation par affectation.

**Le calcul** (`src/lib/career/evaluations.ts`) :

- Une mission et ses heures ne comptent que si l'agent est venu ; chaque évaluation compte pour la note moyenne et la
  fiabilité (présence, ponctualité, incidents, notes).
- Les statistiques sont recalculées à partir de **toutes** les évaluations, puis le niveau suit les seuils :

| Niveau | Missions | Heures | Note moyenne | Fiabilité | Évaluations |
|--------|----------|--------|--------------|-----------|-------------|
| Confirmé | 5 | 20 | 3,5 / 5 | 70 % | 3 |
| Senior | 20 | 100 | 4,2 / 5 | 85 % | 10 |

- Le niveau Chef de projet n'est **jamais** attribué automatiquement (décision RH).

**API** : `POST /api/teams/assignments/:id/evaluation` (chef de projet de l'affectation ; 409 `NOT_OVER` ou
`ALREADY_EVALUATED`, 404 pour une affectation d'un autre PM). Modèle `Evaluation` (`src/models/Evaluation.ts`),
schémas dans `src/lib/teams/evaluation-schemas.ts`.

**Côté agent** : sur « Mon profil », la carte **« Prochain niveau : Confirmé »** liste chaque critère avec sa
progression (par exemple « Missions réalisées 1 / 5 ») ou « Atteint ».

## 10. Corrections techniques

- **Service worker** (`public/sw.js`, `src/components/pwa/register-sw.tsx`) : il ne met plus en cache que les
  fichiers de production à empreinte. En dev, un service worker laissé par une version Docker de production est
  supprimé avec ses caches. Cela corrige l'erreur d'hydratation où Chrome exécutait un ancien JavaScript.
- Fenêtre « Add a promoter » sur mobile : plus de débordement à droite, noms longs tronqués.
- Modèle `Evaluation` réenregistré à chaque rechargement, comme `TeamAssignment`, pour que `next dev` ne garde pas un
  ancien schéma en mémoire.
- Dates des tests d'offres relatives à aujourd'hui, pour qu'ils ne deviennent pas « dans le passé ».

## 11. Liste des commits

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
| `b0cb480` | Première version de ce document |
| `a25107e` | Extraction de CV dans Next (`unpdf`), suppression du service Python, bio en « je » |
| `a13330d` | Chefs de projet bloqués tant que la RH ne les a pas embauchés |
| `47f9e41` | Contrôle des dates de début et de fin des offres |
| *à committer* | Badge « Niveau insuffisant » et message de refus précis |
| *à committer* | Évaluations et progression de niveau des agents, et cette mise à jour du document |

## 12. Tests et points ouverts

- `npm run typecheck` et `npm test` (**258 tests**) passent.
- `npm run test:e2e` : **104 sur 106**. Nouveaux tests e2e pendant la session : inscription d'un agent, ancien agent
  sans `hiredAt`, profil complet, lecture d'un profil promoteur par un PM, refus des dates d'offre invalides,
  évaluations (droits, doublon, affectation en cours, passage à Confirmé).
- **Échecs déjà présents avant la session** : 2 tests dans `test/applications.e2e.test.ts`. L'un d'eux
  (« rejects duplicate application ») vient de la route de candidature qui renvoie 200 au lieu de 201 : il manque
  `created()` dans son handler.
- **Lint** : 4 erreurs déjà présentes dans le code RH (`setState` dans un effet dans `offline-banner.tsx`,
  `my-applications.tsx`, `offer-list.tsx`, et un `'` non échappé).
- **Niveau qui redescend** : tout étant recalculé, de mauvaises évaluations peuvent faire repasser un agent sous un
  seuil. À trancher si un niveau acquis doit rester acquis.
- **Mode dev** : une erreur `Performance.measure … negative time stamp` de Next peut bloquer un onglet sur
  « Chargement… » ; recharger ou ouvrir un nouvel onglet. Si une modification semble ignorée par le serveur, relancer
  `npm run dev`.
- **À surveiller** : beaucoup d'appels répétés à `/api/notifications` depuis le menu, possible boucle.
- **Build de production** : lancer `npm run build` une fois avant de déployer (non vérifié pendant la session).
- Le dossier `python-cv-extractor` d'origine (à côté de `thirdeye-pwa`, hors du dépôt) n'est plus utilisé.
