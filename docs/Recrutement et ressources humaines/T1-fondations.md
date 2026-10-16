# T1 - Fondations du module 3

## Périmètre livré

T1 pose les briques sans route API ni interface utilisateur :

- le modèle MongoDB `Skill` et son seed idempotent ;
- la configuration versionnée des paliers de carrière ;
- les fonctions pures de calcul du palier et de la fiabilité ;
- le bus d'événements interne synchrone ;
- les tests unitaires Vitest associés.

Les règles de portée, d'authentification et de réponse API restent celles de [AUTH.md](../AUTH.md). Une future route devra être ajoutée à l'OpenAPI et couverte par des tests e2e conformément à ces règles.

## Compétences

Le modèle est défini dans `src/models/Skill.ts`.

| Champ | Règle |
|---|---|
| `name` | Nom affiché, obligatoire, trimé, 100 caractères maximum |
| `nameKey` | Clé normalisée par trim, normalisation Unicode NFKC et minuscules françaises ; index unique |
| `category` | Une des six catégories ci-dessous |
| `isActive` | Booléen, `true` par défaut |
| `createdAt`, `updatedAt` | Horodatage Mongoose |

L'index composé `{ category: 1, isActive: 1 }` permet les futures listes filtrées par catégorie et statut. Le hook de validation recalcule `nameKey` si le nom change. La contrainte unique porte sur `nameKey`, ce qui rend les noms insensibles à la casse.

### Seed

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

## Paliers de carrière

La source de vérité est `src/lib/career/levels.ts`. Il n'y a pas de collection MongoDB `CareerLevel` en T1.

La version courante est `rulesVersion: 1`.

| Palier | Missions minimum | Heures minimum | Note moyenne minimum | Fiabilité minimum | Évaluations minimum | Attribution |
|---|---:|---:|---:|---:|---:|---|
| `BEGINNER` | 0 | 0 | 0 | 0 | 0 | Automatique par défaut |
| `CONFIRMED` | 5 | 20 | 3,5 | 70 | 3 | Automatique si tous les critères sont atteints |
| `SENIOR` | 20 | 100 | 4,2 | 85 | 10 | Automatique si tous les critères sont atteints |
| `PROJECT_MANAGER` | 40 | 200 | 4,5 | 90 | 15 | Jamais automatique ; soumis à une promotion |

Les valeurs représentent des seuils inclusifs. Elles sont volontairement conservatrices : le palier confirmé demande un premier historique d'activité et le palier senior combine volume, qualité, évaluations et fiabilité. Le palier `PROJECT_MANAGER` sert de seuil d'éligibilité, mais `computeLevel` ne renvoie jamais ce niveau comme `level` automatique.

## Calcul du palier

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

## Calcul de la fiabilité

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

### Poids

| Signal | Poids | Calcul |
|---|---:|---|
| Présence | 35 % | `attended / scheduled`, borné entre 0 et 100 |
| Ponctualité | 25 % | `onTime / attended`, borné entre 0 et 100 |
| Incidents | 20 % | `100 - 20 * incidents`, borné entre 0 et 100 |
| Notes | 20 % | `ratingAvg / 5 * 100`, borné entre 0 et 100 |

Le résultat final est borné entre 0 et 100. S'il n'y a aucune session planifiée, la présence et la ponctualité sont considérées neutres à 100. S'il y a des sessions planifiées mais aucune présence, la ponctualité vaut 0. Sans évaluation (`ratingCount <= 0`), la composante de note vaut 0.

Les signaux `attended`, `scheduled`, `onTime` et `incidents` proviennent du futur module 4. Si l'un d'eux est absent, le calcul abandonne les autres signaux terrain et utilise uniquement les notes, avec `basis: 'ratings_only'`. Lorsque les signaux terrain sont tous disponibles, le résultat porte `basis: 'full'`.

## Bus d'événements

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

## Tests

Les tests sans base couvrent :

- `computeLevel` sans statistiques, aux seuils exacts, juste sous une borne, avec zéro évaluation et avec l'éligibilité `PROJECT_MANAGER` ;
- `computeReliability` en mode `ratings_only`, aux bornes 0 et 100 et avec valeurs bornées ;
- le bus dans l'ordre d'enregistrement et avec un handler qui lève une erreur sans interrompre le suivant.

Fichiers :

- `src/lib/career/compute.test.ts`
- `src/lib/career/reliability.test.ts`
- `src/lib/events/bus.test.ts`

## Vérification de T1

T1 a été validée avec :

```bash
npm run lint
npm run typecheck
npm test
npm run test:e2e
```

Résultat au moment de la documentation : lint et typecheck passent, la suite unitaire compte 34 tests réussis et la suite e2e compte 34 tests réussis.
