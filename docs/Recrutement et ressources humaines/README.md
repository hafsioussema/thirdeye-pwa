# Recrutement et ressources humaines

## Module 3

Le module 3 organise le cycle de recrutement et de progression des profils terrain et des chefs de projet :

```mermaid
flowchart LR
    P[Profils] --> O[Offres]
    O --> C[Candidatures]
    C --> E[Équipes]
    E --> V[Évaluations]
    V --> R[Réputation]
    R --> P
```

Le flux cible couvre :

1. **Profils** : compétences, expérience, disponibilité, rôle et niveau de carrière.
2. **Offres** : publication d'un besoin et définition du profil recherché.
3. **Candidatures** : réception, qualification et suivi d'une candidature jusqu'à la décision.
4. **Équipes** : constitution des équipes, affectation et suivi des personnes recrutées.
5. **Évaluations** : notes, présence, ponctualité et incidents après les missions.
6. **Réputation** : fiabilité, historique des évaluations et progression de carrière.

## Règles retenues

### Qui publie pour qui

- Le **Project Manager** publie les besoins destinés aux **agents terrain**.
- Les **Ressources humaines** publient les besoins destinés aux **chefs de projet**.
- Les droits de publication seront contrôlés côté serveur, indépendamment de ce que l'interface affiche.

### Deux niveaux de recrutement

Le recrutement est volontairement séparé en deux étapes :

1. **Embauche du profil** : le passage candidat vers embauché est matérialisé par `hiredAt`. Cette étape ouvre l'accès au périmètre métier du rôle courant.
2. **Candidature sur une offre** : une `Application` relie ensuite une personne embauchée à une offre précise et porte le suivi de la sélection, de l'acceptation ou du refus.

`hiredAt` décrit donc l'état de la relation avec l'organisation. `Application` décrit la participation à un besoin opérationnel. Une candidature ne remplace pas l'embauche et ne doit pas être utilisée comme un contrôle d'autorisation.

### Rôle et niveau de carrière

- Le niveau courant est stocké dans le champ `careerLevel` du profil.
- Les paliers `BEGINNER`, `CONFIRMED` et `SENIOR` peuvent être calculés automatiquement à partir des règles versionnées.
- Le seuil `PROJECT_MANAGER` ne donne jamais automatiquement le rôle `PROJECT_MANAGER`.
- Seul le passage validé au niveau **Chef de projet** change le rôle métier : les seuils rendent le profil éligible, puis une décision de promotion explicite modifie le rôle.
- Les règles de T1 sont documentées plus bas, dans [T1 : Fondations](#t1--fondations). Le champ `careerLevel` et les workflows qui l'exploitent seront raccordés dans les tâches suivantes.

## Avancement

| Tâche | Sujet | État |
|---|---|---|
| T1 | [Fondations : compétences, seed, règles de carrière, fiabilité et bus d'événements](#t1--fondations) | 2026-10-16, **terminée** |
| T2 / T2b | [ProfessionalProfile, CV public, profil UI et référentiel de compétences](T2-profil-professionnel.md) | 2026-10-16, **terminée** |
| T3 / T3b | [JobOffer, publication, consultation et écrans des offres](T3-offres.md) | 2026-10-16, **terminée** |
| T4 | [Candidatures et matching](T4-candidatures-matching.md) | **terminée** |
| T5 | Qualification et traitement des candidatures agents | En partie : [entretien vidéo avec l'IA](entretien-video-ia.md) |
| T6 | Recrutement des chefs de projet par les RH | En partie : [offres RH pour chefs de projet](#offres-rh-pour-chefs-de-projet), accès bloqué avant embauche ([session](README-session-2026-10-22.md#2-accès-des-agents-terrain-et-des-chefs-de-projet)), [entretien en ligne avec Google Meet](README-session-2026-10-25.md#6-entretien-en-ligne-rh-et-chef-de-projet) |
| T7 | Embauche, équipes et affectations | En partie : accès direct des agents, profil d'un promoteur avant ajout ([session](README-session-2026-10-22.md)) |
| T8 | Suivi des missions et signaux terrain | À faire |
| T9 | Présence, ponctualité et incidents | En partie : saisis dans les évaluations ([session](README-session-2026-10-22.md#9-évaluations-et-progression-de-niveau-des-agents)) |
| T10 | Évaluations et notes | **terminée** ([session](README-session-2026-10-22.md#9-évaluations-et-progression-de-niveau-des-agents)) |
| T11 | Calcul et historique de la réputation | À faire |
| T12 | Progression `careerLevel` et promotion Chef de projet | En partie : progression automatique Débutant, Confirmé, Senior ([session](README-session-2026-10-22.md#9-évaluations-et-progression-de-niveau-des-agents)) ; promotion Chef de projet à faire |
| T13 | Vues et tableaux de suivi RH | À faire |
| T14 | Notifications et événements métier persistés | En partie : rappel la veille d'une mission, notification d'évaluation, entretien planifié ou annulé |
| T15 | Durcissement, documentation API et validation complète du module | À faire |

Les intitulés des tâches futures servent de feuille de route du module. Une tâche n'est considérée terminée qu'après son code, ses tests et sa documentation associés.

## Références

- ⚠️ **[IMPORTANT : configuration, clés et lancement](IMPORTANT-configuration.md)** : `.env` et `.env.local`, clés Groq et Google, expiration Google Meet tous les 7 jours, ports 3000 / 3001 / 3002
- [Journal de la session du 22 au 25 octobre 2026](README-session-2026-10-22.md)
- [Journal de la session du 25 octobre au 3 novembre 2026](README-session-2026-10-25.md) : hors ligne, candidatures, intégration, entretien en ligne
- [Entretien vidéo avec l'IA](entretien-video-ia.md) : parcours, langue, vidéo et limites de Vercel, IA gratuite (Groq), API, règles et tests
- [Authentification et autorisation](../AUTH.md)
- [Commandes du dépôt](../COMMANDS.md)

---

## Offres RH pour chefs de projet

### Objet

Cette modification permet aux ressources humaines de publier des offres de recrutement destinées aux chefs de projet et permet aux chefs de projet embauches de les consulter et de postuler.

### Fonctionnalites ajoutees

#### Visibilite pour les chefs de projet

- Une offre creee par un utilisateur `HR_MANAGER` cible automatiquement le role `PROJECT_MANAGER`.
- Une offre est visible dans les offres disponibles uniquement apres sa publication.
- Un chef de projet embauche consulte ces offres depuis `/app/missions/disponibles`.
- Le serveur filtre les offres par statut `OPEN` et par role cible `PROJECT_MANAGER`.
- Les offres destinees aux agents terrain ne sont pas affichees aux chefs de projet.

#### Modification par le RH auteur

- Le RH qui a cree l'offre peut modifier une offre au statut `DRAFT`.
- Le RH auteur peut aussi modifier son offre au statut `OPEN`, donc deja publiee.
- Cette modification est limitee aux offres ouvertes ciblees vers les chefs de projet.
- Un autre RH ne peut pas modifier l'offre.
- Un chef de projet ne peut pas modifier l'offre RH.
- Une offre fermee ou pourvue ne peut plus etre modifiee.
- Le role cible, le statut et le compteur de candidatures restent controles par le serveur.

### Fichiers modifies

- `src/lib/offers/service.ts` : autorisation serveur de modifier une offre RH ouverte.
- `src/app/api/offers/[id]/route.ts` : documentation de la regle de modification de l'API.
- `src/app/(app)/app/offres/page.tsx` : transmission de la permission d'edition publiee a l'interface RH.
- `src/components/recruitment/offer-list.tsx` : affichage du bouton Modifier pour les offres RH ouvertes.
- `messages/fr.json` et `messages/en.json` : mise a jour des messages d'erreur.
- `test/offers.e2e.test.ts` : tests de visibilite chef de projet et de modification RH apres publication.

### Validation

- Suite e2e des offres : 6 tests passes.
- Tests des messages : 2 tests passes.
- `git diff --check` : aucune erreur de format detectee.

Le typecheck global contient encore des erreurs preexistantes dans `test/applications.e2e.test.ts`, sans rapport avec cette fonctionnalite.

---

## T1 : Fondations

### Périmètre livré

T1 pose les briques sans route API ni interface utilisateur :

- le modèle MongoDB `Skill` et son seed idempotent ;
- la configuration versionnée des paliers de carrière ;
- les fonctions pures de calcul du palier et de la fiabilité ;
- le bus d'événements interne synchrone ;
- les tests unitaires Vitest associés.

Les règles de portée, d'authentification et de réponse API restent celles de [AUTH.md](../AUTH.md). Une future route devra être ajoutée à l'OpenAPI et couverte par des tests e2e conformément à ces règles.

### Compétences

Le modèle est défini dans `src/models/Skill.ts`.

| Champ | Règle |
|---|---|
| `name` | Nom affiché, obligatoire, trimé, 100 caractères maximum |
| `nameKey` | Clé normalisée par trim, normalisation Unicode NFKC et minuscules françaises ; index unique |
| `category` | Une des six catégories ci-dessous |
| `isActive` | Booléen, `true` par défaut |
| `createdAt`, `updatedAt` | Horodatage Mongoose |

L'index composé `{ category: 1, isActive: 1 }` permet les futures listes filtrées par catégorie et statut. Le hook de validation recalcule `nameKey` si le nom change. La contrainte unique porte sur `nameKey`, ce qui rend les noms insensibles à la casse.

#### Seed

Le script `scripts/seed-skills.ts` contient 25 compétences. Il utilise `upsert` avec `$setOnInsert` : une exécution répétée ne crée pas de doublon et ne remplace pas une compétence déjà présente.

| Catégorie | Compétences |
|---|---|
| `TERRAIN` | Mise en rayon, Merchandising, Inventaire, Check-in terrain |
| `VENTE` | Prospection, Négociation, Vente conseil, Relation client |
| `ANIMATION` | Démonstration produit, Animation commerciale, Événementiel, Prise de parole |
| `GESTION` | Encadrement d'équipe, Planification, Suivi budgétaire, Reporting |
| `LOGISTIQUE` | Gestion des stocks, Préparation de commande, Gestion des livraisons, Planification logistique |
| `LANGUES` | Français, Anglais, Arabe, Espagnol, Italien |

Commande :

```bash
npm run seed:skills
```

La commande lit `MONGODB_URI`, initialise les index du modèle, puis se connecte à la base configurée. Les compétences existantes sont conservées.

### Paliers de carrière

La source de vérité est `src/lib/career/levels.ts`. Il n'y a pas de collection MongoDB `CareerLevel` en T1.

La version courante est `rulesVersion: 1`.

| Palier | Missions minimum | Heures minimum | Note moyenne minimum | Fiabilité minimum | Évaluations minimum | Attribution |
|---|---:|---:|---:|---:|---:|---|
| `BEGINNER` | 0 | 0 | 0 | 0 | 0 | Automatique par défaut |
| `CONFIRMED` | 5 | 20 | 3,5 | 70 | 3 | Automatique si tous les critères sont atteints |
| `SENIOR` | 20 | 100 | 4,2 | 85 | 10 | Automatique si tous les critères sont atteints |
| `PROJECT_MANAGER` | 40 | 200 | 4,5 | 90 | 15 | Jamais automatique ; soumis à une promotion |

Les valeurs représentent des seuils inclusifs. Elles sont volontairement conservatrices : le palier confirmé demande un premier historique d'activité et le palier senior combine volume, qualité, évaluations et fiabilité. Le palier `PROJECT_MANAGER` sert de seuil d'éligibilité, mais `computeLevel` ne renvoie jamais ce niveau comme `level` automatique.

### Calcul du palier

La fonction pure est :

```ts
computeLevel(
  stats: {
    missions?: number
    hours?: number
    ratingAvg?: number
    ratingCount?: number
    reliability?: number
  },
  rules?: CareerRules,
): {
  level: CareerLevelKey
  nextLevel: CareerLevelKey | null
  met: Array<{ criterion: CareerCriterion; required: number; actual: number }>
  missing: Array<{ criterion: CareerCriterion; required: number; actual: number }>
  eligibleForPromotion: boolean
}
```

Comportement :

- les niveaux automatiques sont évalués dans l'ordre `BEGINNER`, `CONFIRMED`, `SENIOR` ; le niveau le plus élevé dont tous les seuils sont atteints est conservé ;
- une statistique absente, non finie ou négative est expliquée comme `actual: 0` ;
- `nextLevel` est le prochain palier automatique, puis `PROJECT_MANAGER` depuis `SENIOR` ;
- `met` et `missing` décrivent les cinq critères du prochain palier, avec le seuil et la valeur actuelle ;
- `eligibleForPromotion` vaut `true` lorsque les cinq seuils `PROJECT_MANAGER` sont atteints ; cela ne modifie pas `level` ;
- les comparaisons utilisent `actual >= required`, donc les bornes exactes sont validées ;
- zéro évaluation ne permet jamais de satisfaire `nbEvaluationsMin`, même si une note moyenne est fournie.

Cette fonction n'importe ni Mongoose ni une donnée externe : elle est déterministe et peut être utilisée dans une route, un service ou une future page sans changer la règle métier.

### Calcul de la fiabilité

La fonction pure est :

```ts
computeReliability(signals: Partial<{
  attended: number
  scheduled: number
  onTime: number
  incidents: number
  ratingAvg: number
  ratingCount: number
}>): {
  score: number
  basis: 'full' | 'ratings_only'
}
```

#### Poids

| Signal | Poids | Calcul |
|---|---:|---|
| Présence | 35 % | `attended / scheduled`, borné entre 0 et 100 |
| Ponctualité | 25 % | `onTime / attended`, borné entre 0 et 100 |
| Incidents | 20 % | `100 - 20 * incidents`, borné entre 0 et 100 |
| Notes | 20 % | `ratingAvg / 5 * 100`, borné entre 0 et 100 |

Le résultat final est borné entre 0 et 100. S'il n'y a aucune session planifiée, la présence et la ponctualité sont considérées neutres à 100. S'il y a des sessions planifiées mais aucune présence, la ponctualité vaut 0. Sans évaluation (`ratingCount <= 0`), la composante de note vaut 0.

Les signaux `attended`, `scheduled`, `onTime` et `incidents` proviennent du futur module 4. Si l'un d'eux est absent, le calcul abandonne les autres signaux terrain et utilise uniquement les notes, avec `basis: 'ratings_only'`. Lorsque les signaux terrain sont tous disponibles, le résultat porte `basis: 'full'`.

### Bus d'événements

Le bus est défini dans `src/lib/events/bus.ts`. Les noms sont typés par `EventName` :

- `job.published`
- `application.received`
- `agent.hired`
- `contract.signed`
- `rating.submitted`
- `tier.upgraded`
- `reputation.updated`

L'interface publique est :

```ts
on(name, handler): () => boolean
emit(name, payload): void
```

`on` enregistre le handler et renvoie une fonction de désinscription. `emit` appelle les handlers de façon synchrone, dans leur ordre d'enregistrement. Chaque handler est entouré d'un `try/catch` : une exception est envoyée à `console.error`, puis l'émission continue avec le handler suivant. Une erreur ne remonte donc pas à l'émetteur et ne supprime pas les autres abonnements.

Cette interface est volontairement stable pour permettre le remplacement futur de l'implémentation par Redis Streams sans changer les noms d'événements ni les points d'appel.

### Tests

Les tests sans base couvrent :

- `computeLevel` sans statistiques, aux seuils exacts, juste sous une borne, avec zéro évaluation et avec l'éligibilité `PROJECT_MANAGER` ;
- `computeReliability` en mode `ratings_only`, aux bornes 0 et 100 et avec valeurs bornées ;
- le bus dans l'ordre d'enregistrement et avec un handler qui lève une erreur sans interrompre le suivant.

Fichiers :

- `src/lib/career/compute.test.ts`
- `src/lib/career/reliability.test.ts`
- `src/lib/events/bus.test.ts`

### Vérification de T1

T1 a été validée avec :

```bash
npm run lint
npm run typecheck
npm test
npm run test:e2e
```

Résultat au moment de la documentation : lint et typecheck passent, la suite unitaire compte 34 tests réussis et la suite e2e compte 34 tests réussis.
