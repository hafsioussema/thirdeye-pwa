# T3 - JobOffer, publication et consultation

## 1. Objectif

T3 ajoute le cycle de vie des offres de mission : création en brouillon, modification, publication, fermeture et consultation des offres ouvertes. La tâche se place dans la partie **offres** du module 3, après les profils T2 et avant les candidatures. Aucune candidature n'est créée dans cette tâche.

## 2. Ce qui a été réalisé

- Création du modèle `JobOffer` avec ciblage de rôle, planning, rémunération en centimes, compétences requises, palier minimal, statut et localisation optionnelle.
- Calcul serveur de `targetRole` : un `PROJECT_MANAGER` cible `SALES_PROMOTER`, un `HR_MANAGER` cible `PROJECT_MANAGER`.
- Création des offres en `DRAFT` uniquement.
- Liste des offres propres aux PM/RH et liste globale pour ADMIN.
- Lecture et modification d'une offre par son propriétaire, avec modification limitée aux offres `DRAFT`.
- Publication atomique `DRAFT` vers `OPEN` et fermeture atomique `OPEN` vers `CLOSED`.
- Consultation des offres `OPEN` avec portée par rôle, filtres ville, compétence, rémunération minimale, distance et pagination curseur.
- Vérification côté service des compétences existantes et actives.
- Émission de `job.published` après publication et audit des publications/fermetures.
- Ajout des routes au registre OpenAPI et couverture e2e des rôles, scopes, transitions et validations.

Volontairement hors périmètre : aucune candidature, aucun modèle `Application` ou `Team`, aucune affectation, aucun compteur `filledCount` alimenté par une candidature et aucune UI d'offres.

## 3. Fichiers créés et modifiés

| Chemin | Rôle |
|---|---|
| `src/models/JobOffer.ts` | Modèle Mongoose JobOffer, enums, validations et indexes |
| `src/lib/offers/schemas.ts` | Schémas Zod stricts des bodies, queries, params et réponses |
| `src/lib/offers/service.ts` | Création, scope, CRUD brouillon, transitions, recherche et sérialisation |
| `src/app/api/offers/route.ts` | POST création et GET liste des offres |
| `src/app/api/offers/[id]/route.ts` | GET/PATCH d'une offre propriétaire |
| `src/app/api/offers/[id]/publish/route.ts` | POST publication atomique |
| `src/app/api/offers/[id]/close/route.ts` | POST fermeture atomique |
| `src/app/api/offers/open/route.ts` | GET des offres ouvertes ciblant le rôle métier du lecteur |
| `src/lib/openapi/registry.ts` | Enregistrement des routes T3 dans OpenAPI |
| `test/offers.e2e.test.ts` | Tests e2e de publication, scopes, transitions, filtres et pagination |
| `docs/AUTH.md` | Tableau des endpoints offres |
| `docs/Recrutement et ressources humaines/README.md` | Avancement T3 du module |

## 4. Modèles de données

| Champ | Type et contrainte |
|---|---|
| `ownerId` | `ObjectId` référence `User`, obligatoire |
| `targetRole` | `PROJECT_MANAGER` ou `SALES_PROMOTER`, calculé par le service |
| `title` | Chaîne obligatoire, 160 caractères maximum |
| `description` | Chaîne obligatoire, 5000 caractères maximum |
| `headcount` | Entier de 1 à 200 |
| `city` | Chaîne obligatoire, 100 caractères maximum |
| `location` | GeoJSON `Point` optionnel, coordonnées `[longitude, latitude]` |
| `startDate`, `endDate` | Dates obligatoires, `endDate >= startDate` |
| `schedule` | `days[]`, `from`, `to`, heures `HH:mm`, jours non vides |
| `payCents` | Entier supérieur ou égal à 0 |
| `payUnit` | `HOUR`, `DAY` ou `MISSION` |
| `requiredSkills` | Tableau d'`ObjectId` vers `Skill`, références vérifiées actives par le service |
| `minLevel` | `CareerLevelKey`, défaut `BEGINNER` |
| `campaignId` | `ObjectId` optionnel sans référence Mongoose |
| `status` | `DRAFT`, `OPEN`, `FILLED` ou `CLOSED`, défaut `DRAFT` |
| `filledCount` | Entier, défaut 0, réservé aux futurs flux de candidatures |
| `publishedAt`, `closedAt` | Dates nullable, écrites par les transitions serveur |
| Indexes | `(ownerId, status)`, `(status, targetRole, city)` et `2dsphere` sur `location` |

## 5. Endpoints

| Méthode | Chemin | Rôles autorisés | `allowRestricted` | Portée appliquée | Codes d'erreur principaux |
|---|---|---|---|---|---|
| POST | `/api/offers` | `PROJECT_MANAGER`, `HR_MANAGER` | non | `ownerId` vient de `ctx.user`; `targetRole` vient du rôle du principal | 400 validation/Skill, 401, 403 `NOT_HIRED` |
| GET | `/api/offers` | `PROJECT_MANAGER`, `HR_MANAGER`, `ADMIN` | non | PM/RH voient leurs offres ; ADMIN voit tout, dans la requête | 400 curseur/filtre, 401, 403 |
| GET | `/api/offers/:id` | `PROJECT_MANAGER`, `HR_MANAGER` | non | Propriétaire uniquement ; autre propriétaire = 404 | 400 ID, 401, 403, 404 |
| PATCH | `/api/offers/:id` | `PROJECT_MANAGER`, `HR_MANAGER` | non | Propriétaire et statut `DRAFT` uniquement | 400, 401, 403, 404, 409 |
| POST | `/api/offers/:id/publish` | `PROJECT_MANAGER`, `HR_MANAGER` | non | Propriétaire et transition conditionnelle `DRAFT` vers `OPEN` | 400 ID, 401, 403, 404, 409 |
| POST | `/api/offers/:id/close` | `PROJECT_MANAGER`, `HR_MANAGER` | non | Propriétaire et transition conditionnelle `OPEN` vers `CLOSED` | 400 ID, 401, 403, 404, 409 |
| GET | `/api/offers/open` | `SALES_PROMOTER`, `PROJECT_MANAGER` | non | `status: OPEN` et `targetRole` correspondant au rôle du principal dans la requête | 400 filtre/curseur, 401, 403, 429 non applicable |

La pagination des listes est bornée à 100 éléments par page. La réponse contient `items` et `nextCursor`.

## 6. Règles métier et décisions

- Le body ne contient pas `targetRole`. Un PM publie toujours pour les agents terrain et un RH toujours pour les chefs de projet.
- Un rôle non propriétaire ne peut ni lire ni modifier une offre par identifiant ; l'existence de l'offre n'est pas révélée et la réponse est 404.
- Une offre est créée en `DRAFT`. Ses champs sensibles ne sont modifiables que dans cet état.
- La publication utilise `updateOne` avec `status: DRAFT` dans le filtre, sans séquence lire puis écrire. Une seconde publication renvoie 409.
- La fermeture utilise `updateOne` avec `status: OPEN` dans le filtre. Une offre non ouverte renvoie 409.
- Les offres ouvertes sont filtrées par le rôle cible dans la requête : les agents voient les offres pour agents et les PM voient les offres pour PM dans le cadre de leur évolution.
- Les Skills sont validées dans le service, car le body ne suffit pas à garantir qu'elles existent et sont actives.
- Les sommes sont en centimes entiers. Aucun montant flottant n'est accepté.
- `campaignId` est un ObjectId libre jusqu'à l'existence du module 2, sans `ref` Mongoose.

## 7. Sécurité

- Tous les handlers passent par `route()` avec un `access` explicite et sans `allowRestricted`, car les offres sont des routes métier.
- L'identité et la propriété viennent de `ctx.user`; `ownerId` et `targetRole` ne sont jamais acceptés depuis le body.
- Les requêtes d'offre utilisent `$and` pour combiner scope propriétaire, statut, pagination et filtres utilisateur.
- Les IDs de route sont validés par `idParams`; les curseurs et IDs de Skills sont validés avant Mongo.
- Les bodies sont des `z.strictObject` : `targetRole`, `ownerId`, `status`, `filledCount`, `publishedAt` et autres champs inconnus sont rejetés.
- Les réponses passent par `toPublicJobOffer` et ne renvoient jamais de document Mongoose brut, secret ou hash.
- `audit('offer.published')` et `audit('offer.closed')` sont émis avec l'identifiant de l'acteur et de l'offre, sans donnée sensible.

## 8. Événements

T3 émet l'événement interne typé suivant après une publication réussie :

- `job.published` avec `offerId`, `ownerId` et `targetRole`.

T3 ne consomme aucun événement. Les candidatures et affectations qui pourront écouter cet événement sont reportées aux tâches suivantes.

Les audits émis sont :

- `offer.published` ;
- `offer.closed`.

## 9. Tests

Les tests e2e couvrent :

- publication PM vers `SALES_PROMOTER` ;
- publication RH vers `PROJECT_MANAGER` ;
- rejet de `targetRole` injecté dans le body ;
- rejet de SP à la création et de PM non embauché avec `NOT_HIRED` ;
- accès propriétaire et 404 pour un autre PM ;
- dates incohérentes et Skills inconnues/inactives ;
- double publication en 409 ;
- émission de `job.published` ;
- visibilité complète ADMIN ;
- filtrage des offres ouvertes par rôle cible ;
- pagination bornée à 100.

Commandes :

```bash
npm test
npm run test:e2e
```

## 10. Comment vérifier à la main

1. Démarrer MongoDB, charger les compétences avec `npm run seed:skills`, puis démarrer l'application avec `npm run dev`.
2. Ouvrir Swagger sur `/api/docs`, se connecter comme PM embauché et appeler `POST /api/offers` sans champ `targetRole`. La réponse attendue est `201` avec `status: "DRAFT"` et `targetRole: "SALES_PROMOTER"`.
3. Appeler `POST /api/offers/{id}/publish`. La réponse attendue est `OPEN`; répéter l'appel doit renvoyer `409`.
4. Se connecter comme SP et appeler `GET /api/offers/open`. La liste contient les offres ouvertes ciblant `SALES_PROMOTER`, pas celles ciblant `PROJECT_MANAGER`.
5. Se connecter comme un autre PM et appeler `GET /api/offers/{id}`. La réponse attendue est `404`.
6. Se connecter comme PM non embauché et appeler `POST /api/offers`. La réponse attendue est `403` avec `code: "NOT_HIRED"`.

## 11. Limites connues et suite

- Aucun modèle `Application` n'est créé en T3 : le dépôt d'une candidature et le suivi de sélection sont reportés à T4/T5.
- `filledCount` reste à 0 et les statuts `FILLED` ne sont pas alimentés tant que les candidatures et affectations n'existent pas.
- La branche de portée Project Manager liée à ses offres ou à ses équipes concerne la lecture des profils et reste celle reportée de T2 à T4/T5.
- `campaignId` n'est pas encore relié au module 2.
- Aucun écran UI d'administration ou de consultation des offres n'est ajouté en T3.
