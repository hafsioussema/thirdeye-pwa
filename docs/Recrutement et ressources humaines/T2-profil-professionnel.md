# T2 - ProfessionalProfile

## 1. Objectif

T2 ajoute le profil professionnel persistant des agents terrain et des Project Managers, avec compétences référencées, expériences, disponibilité, localisation et statistiques dérivées. La tâche se place dans la partie **profils** du module 3 et prépare les futures étapes offres, candidatures, équipes, évaluations et réputation. Elle ajoute aussi le partage contrôlé d'un CV public, sans modifier les offres.

## 2. Ce qui a été réalisé

- Création à la demande d'un `ProfessionalProfile` au premier accès.
- Migration paresseuse de `phone`, `bio` et des anciennes compétences `User` vers le profil professionnel.
- Ajout de `GET/PATCH /api/profiles/me` avec `skillIds` référencés vers des compétences actives.
- Conservation de `PATCH /api/users/me/profile` et de sa réponse historique `skills: string[]`, avec résolution insensible à la casse par `Skill.nameKey`.
- Lecture de `GET /api/users/me` et de la liste utilisateur depuis `ProfessionalProfile` pour les champs contact et compétences.
- Recherche de profils pour `ADMIN` et `HR_MANAGER`, avec filtres ville, compétence, palier, proximité et curseur limité à 50 résultats.
- Lecture d'un profil par `ADMIN` ou `HR_MANAGER`, avec contact visible dans leur périmètre.
- Activation, régénération et désactivation d'un lien CV public pour un agent embauché.
- CV public limité au nom, titre, compétences, expériences, statistiques, palier et note, sans email ni téléphone.
- Tests unitaires du sérialiseur et tests e2e des routes, de la compatibilité historique, des rôles, de `NOT_HIRED`, du partage et du CV public.

Volontairement hors périmètre : aucun modèle `Offer`, `Application` ou `Team`, aucune branche de portée Project Manager liée à ses offres ou équipes, aucune interface modifiée et aucune écriture client des statistiques ou du palier de carrière.

## 3. Fichiers créés et modifiés

| Chemin | Rôle |
|---|---|
| `src/models/ProfessionalProfile.ts` | Modèle Mongoose du profil professionnel, statistiques, disponibilité, localisation et partage |
| `src/lib/profiles/scope.ts` | Scope ADMIN/RH et décision de révélation du contact |
| `src/lib/profiles/schemas.ts` | Schémas Zod stricts des entrées et réponses T2 |
| `src/lib/profiles/service.ts` | Création paresseuse, migration, mises à jour, recherche, partage et sérialisation |
| `src/lib/profiles/service.test.ts` | Test unitaire du masquage contact |
| `src/app/api/profiles/me/route.ts` | GET/PATCH du profil courant |
| `src/app/api/profiles/route.ts` | Recherche de profils HR/Admin |
| `src/app/api/profiles/[id]/route.ts` | Lecture d'un profil HR/Admin |
| `src/app/api/profiles/me/share/route.ts` | POST/DELETE du partage CV |
| `src/app/api/cv/[token]/route.ts` | Lecture publique du CV avec rate limit |
| `src/lib/openapi/registry.ts` | Enregistrement des nouvelles routes OpenAPI |
| `src/lib/users/service.ts` | Délégation des réponses utilisateur au profil professionnel |
| `src/models/User.ts` | Anciens champs `phone`, `bio`, `skills` marqués dépréciés |
| `test/auth.e2e.test.ts` | Fixture Skill et nettoyage du profil pour la compatibilité historique |
| `test/profiles.e2e.test.ts` | Couverture e2e des profils et du CV public |
| `docs/AUTH.md` | Tableau des endpoints T2 |
| `docs/Recrutement et ressources humaines/README.md` | Index du module et avancement T1/T2 |

## 4. Modèles de données

| Modèle/champ | Type et contrainte |
|---|---|
| `ProfessionalProfile.userId` | `ObjectId`, référence `User`, obligatoire et unique |
| `headline` | Chaîne optionnelle, 160 caractères maximum |
| `bio` | Chaîne optionnelle, 2000 caractères maximum |
| `phone` | Chaîne optionnelle, 30 caractères maximum |
| `city` | Chaîne optionnelle, 100 caractères maximum |
| `location` | GeoJSON `Point` optionnel, coordonnées `[longitude, latitude]`, index `2dsphere` |
| `skills` | Tableau d'`ObjectId` vers `Skill`, maximum 30, compétences actives uniquement |
| `experiences` | Sous-documents, maximum 20, titre, organisation, dates et description |
| `availability` | Objet simple `days`, `from`, `to` |
| `careerLevel` | Enum carrière, défaut `BEGINNER`, écrit uniquement par le serveur |
| `stats` | `missions`, `hours`, `brands`, `campaigns`, `ratingAvg`, `ratingCount`, `reliability`, écrit uniquement par le serveur |
| `shareToken` | Hash SHA-256 nullable du bearer CV, jamais le token brut |
| `shareEnabled` | Booléen, défaut `false` |
| Indexes | Unique sur `userId`, `2dsphere` sur `location`, composé sur `skills`, `city`, `careerLevel`, `_id` |
| `User.phone`, `User.bio`, `User.skills` | Champs conservés pour rétrocompatibilité et migration paresseuse, désormais dépréciés |

## 5. Endpoints

| Méthode | Chemin | Rôles autorisés | `allowRestricted` | Portée appliquée | Codes d'erreur principaux |
|---|---|---|---|---|---|
| GET | `/api/profiles/me` | `PROJECT_MANAGER`, `SALES_PROMOTER` | oui | Principal courant uniquement | 401, 403 rôle |
| PATCH | `/api/profiles/me` | `PROJECT_MANAGER`, `SALES_PROMOTER` | oui | Principal courant uniquement | 400 validation ou Skill invalide, 401 |
| GET | `/api/profiles` | `ADMIN`, `HR_MANAGER` | non | ADMIN voit tout ; HR voit uniquement PM/SP dans la requête User | 400 filtre ou curseur, 401, 403 |
| GET | `/api/profiles/:id` | `ADMIN`, `HR_MANAGER` | non | Scope User appliqué dans la requête ; objet hors scope = 404 | 400 ID, 401, 403, 404 |
| POST | `/api/profiles/me/share` | `PROJECT_MANAGER`, `SALES_PROMOTER` | non | Principal courant ; compte embauché requis | 401, 403 `NOT_HIRED` ou rôle |
| DELETE | `/api/profiles/me/share` | `PROJECT_MANAGER`, `SALES_PROMOTER` | non | Principal courant ; compte embauché requis | 401, 403 `NOT_HIRED` ou rôle |
| GET | `/api/cv/:token` | public | sans objet | Le hash du token doit correspondre à un profil partageable | 404 token invalide ou partage désactivé, 429 rate limit |
| PATCH | `/api/users/me/profile` | `PROJECT_MANAGER`, `SALES_PROMOTER` | oui | Principal courant ; noms résolus par `Skill.nameKey` | 400 nom inconnu ou body strict, 401 |
| GET | `/api/users/me` | tout rôle authentifié | oui | Principal courant ; contact et compétences lus depuis le profil | 401 |

La recherche accepte un curseur, `skill`, `city`, `minLevel`, `near=longitude,latitude` et `maxKm`. Elle renvoie au maximum 50 profils et le tri reste déterministe par `_id`.

## 6. Règles métier et décisions

- `ProfessionalProfile` est la source de vérité pour `phone`, `bio` et `skills`.
- Le premier accès crée le profil et copie les anciennes valeurs `User`. Les compétences historiques connues sont résolues par `nameKey`; les noms inconnus sont ignorés uniquement pendant cette migration et leur nombre est journalisé sans donnée personnelle.
- L'ancien endpoint continue d'accepter des noms de compétences et renvoie des noms, afin que la page `/profil` reste inchangée.
- Le nouvel endpoint accepte uniquement `skillIds`, dédoublonnés et actifs en base. Un ID inconnu, malformé ou inactif provoque une erreur 400 avec la liste des IDs concernés.
- `stats`, `careerLevel`, `shareToken` et les champs de relation ne sont pas acceptés par les bodies de mise à jour.
- Le partage CV est une action métier : un PM ou SP non embauché reçoit `NOT_HIRED`. Le remplissage du profil reste un auto-service et accepte `allowRestricted`.
- Le scope Project Manager sur les candidatures à ses offres et les membres de ses équipes est reporté à T4/T5, avec les modèles correspondants.
- Le CV public compare le token reçu à son hash SHA-256 et ne renvoie jamais les contacts.

## 7. Sécurité

- Les handlers utilisent tous `route()` avec un `access` explicite, des schémas `z.strictObject` et des paramètres validés.
- L'identité du profil courant vient de `ctx.user`; aucun `userId` n'est accepté dans le body.
- Les lectures HR/Admin commencent par une requête `User.findOne` ou `User.find` combinée au scope, puis chargent les profils correspondants. Un profil hors scope est invisible ou renvoie 404.
- Les statistiques, le niveau de carrière et le hash de partage ne sont jamais mass-assignables.
- La fonction `toPublicProfile(profile, { revealContact })` est l'unique sérialiseur de profil. Le CV public utilise `revealContact: false`.
- Les tokens de partage bruts ne sont pas stockés ni journalisés ; seul leur hash est persisté. Le lien public retourné par l'activation est le bearer volontaire du CV.
- `audit('profile.share_enabled')` est émis à l'activation/régénération et `audit('profile.share_disabled')` à la désactivation.
- Aucun mot de passe, hash de mot de passe ou JWT n'est renvoyé.

## 8. Événements

Aucun événement du bus interne T1 n'est émis ou consommé par T2.

Les décisions de partage émettent les événements d'audit suivants :

- `profile.share_enabled` ;
- `profile.share_disabled`.

Le futur branchement aux événements de candidature, équipe, évaluation et réputation est reporté aux tâches concernées.

## 9. Tests

Les tests couvrent :

- le masquage et la révélation du contact dans `toPublicProfile` ;
- l'accès candidat au profil courant et à sa mise à jour ;
- la compatibilité de l'ancien endpoint avec les noms de compétences ;
- le rejet des stats, du niveau, du `userId` et du token dans le body ;
- la résolution des compétences inconnues et la portée HR/Admin ;
- le refus de PM, SP et COMPANY sur les lectures de profils ;
- `NOT_HIRED` sur POST/DELETE du partage CV ;
- la désactivation, la régénération et le token CV invalide ;
- l'absence d'email et de téléphone dans le CV public.

Commandes :

```bash
npm test
npm run test:e2e
```

## 10. Comment vérifier à la main

1. Démarrer MongoDB puis créer les compétences : `npm run seed:skills`. Le résultat attendu indique 25 compétences conservées ou insérées.
2. Démarrer Next.js avec `npm run dev`, ouvrir Swagger sur `/api/docs` et appeler `POST /api/auth/register` pour créer un PM.
3. Avec la session du PM, appeler `GET /api/profiles/me`, puis `PATCH /api/profiles/me` avec un `skillIds` provenant du seed. Le résultat contient une compétence `{ id, name, category }`.
4. Appeler `POST /api/profiles/me/share` avant l'embauche : le résultat attendu est `403` avec `code: "NOT_HIRED"`. Après embauche, l'appel retourne un `shareUrl`.
5. Appeler le `shareUrl` sans cookie : le CV répond `200` et ne contient ni `email` ni `phone`. Après `DELETE /api/profiles/me/share`, le même lien répond `404`.
6. Se connecter en HR ou Admin et appeler `GET /api/profiles` ou `GET /api/profiles/:id` : les profils autorisés sont visibles avec leurs contacts ; un rôle COMPANY reçoit `403` sans code métier.

## 11. Limites connues et suite

- La branche Project Manager fondée sur « candidat à ses offres » ou « membre de ses équipes » n'existe pas encore : elle sera ajoutée en T4/T5 avec les modèles `Offer`, `Application` et `Team`.
- Les tests `NOT_HIRED` portent en T2 sur le partage CV, pas sur la lecture des profils. Les tests de lecture liés à la portée Project Manager arriveront en T4/T5.
- Les statistiques sont présentes comme données dérivées mais leur alimentation par missions, marques, campagnes et évaluations appartient aux tâches suivantes.
- La page `/profil` n'a pas été modifiée ; son enrichissement avec les champs ProfessionalProfile est reporté à une tâche UI ultérieure.
- Aucun historique de carrière ni aucune persistance d'événement métier n'est ajouté en T2.

---

## T2b : Profil UI et référentiel de compétences

### 1. Objectif

T2b corrige la régression de la page `/profil` introduite par T2 : la saisie libre des compétences est remplacée par une sélection dans le référentiel actif. La tâche reste dans la partie **profils** du module 3 et ne modifie pas le contrat historique de `/api/users/me/profile`.

### 2. Ce qui a été réalisé

- Ajout de `GET /api/skills` pour les compétences actives, accessible à tout rôle authentifié y compris un candidat non embauché.
- Tri du référentiel par catégorie puis nom.
- Remplacement du champ texte libre par des cases à cocher groupées dans des `fieldset` avec `legend`.
- Pré-cochage des compétences déjà présentes dans `GET /api/profiles/me`.
- Envoi des compétences sous forme de `skillIds` vers `PATCH /api/profiles/me`.
- Compteur traduit `x sur 30` et limite de 30 appliquée dans l'interface et dans le schéma serveur existant.
- Conservation du texte d'introduction et du bouton `Se déconnecter`.
- Résumé d'erreur focalisable et erreur sous le champ concerné.
- Mapping français des codes `UNKNOWN_SKILLS`, `VALIDATION_ERROR`, session expirée, réseau et erreur inconnue.
- Aucun affichage du message brut renvoyé par le serveur.
- Vérification navigateur avec axe-core en clair et sombre, aux largeurs 390 et 1440 pixels.

Hors périmètre : aucun changement du contrat de `/api/users/me/profile`, aucune modification de l'interface d'une autre page et aucun changement des offres, candidatures ou équipes.

### 3. Fichiers créés et modifiés

| Chemin | Rôle |
|---|---|
| `src/lib/skills/service.ts` | Lecture des compétences actives triées |
| `src/lib/skills/schemas.ts` | Schéma de réponse des compétences |
| `src/app/api/skills/route.ts` | Route protégée de lecture du référentiel |
| `src/lib/openapi/registry.ts` | Enregistrement de `/api/skills` dans OpenAPI |
| `src/lib/http/route.ts` | Code `VALIDATION_ERROR` et liste des champs Zod concernés |
| `src/lib/profiles/service.ts` | Code stable `UNKNOWN_SKILLS` pour les IDs invalides |
| `src/lib/profiles/schemas.ts` | Validation du téléphone côté nouveau profil |
| `src/app/profil/page.tsx` | Chargement serveur du profil et du référentiel |
| `src/components/app/profile-form.tsx` | Sélecteur multiple accessible et gestion d'erreurs traduite |
| `messages/fr.json` | Libellés des catégories, compteur et messages français |
| `test/profiles.e2e.test.ts` | Tests du référentiel connecté, anonyme et candidat |
| `docs/AUTH.md` | Tableau des endpoints, dont `/api/skills` |
| `docs/Recrutement et ressources humaines/README.md` | Index T2b daté et marqué terminé |

### 4. Modèles de données

| Élément | Type et contrainte |
|---|---|
| Référentiel `Skill` | Modèle existant, lecture des documents `isActive: true` uniquement |
| Réponse compétence | Objet simple `{ id, name, category }` |
| `skillIds` du nouveau profil | Tableau d'IDs `Skill`, dédoublonné, maximum 30, vérifié actif côté service |
| Ancien `skills` utilisateur | Contrat historique en `string[]`, utilisé uniquement par `/api/users/me/profile` |
| Erreur Zod | `{ message, code: "VALIDATION_ERROR", fields }`, le message reste réservé au serveur |

Aucun nouveau champ MongoDB n'est ajouté par T2b.

### 5. Endpoints

| Méthode | Chemin | Rôles autorisés | `allowRestricted` | Portée appliquée | Codes d'erreur principaux |
|---|---|---|---|---|---|
| GET | `/api/skills` | tout rôle authentifié | oui | Référentiel actif global | 401 si non connecté |
| GET | `/api/profiles/me` | `PROJECT_MANAGER`, `SALES_PROMOTER` | oui | Principal courant | 401, 403 selon le rôle |
| PATCH | `/api/profiles/me` | `PROJECT_MANAGER`, `SALES_PROMOTER` | oui | Principal courant | 400 `UNKNOWN_SKILLS` ou `VALIDATION_ERROR`, 401 |
| PATCH | `/api/users/me/profile` | `PROJECT_MANAGER`, `SALES_PROMOTER` | oui | Principal courant, contrat historique inchangé | 400, 401 |

La page charge directement les services côté serveur pour son rendu initial, puis son formulaire utilise le nouveau contrat `skillIds` pour enregistrer les compétences.

### 6. Règles métier et décisions

- Un candidat non embauché peut lire le référentiel et modifier son profil, car ces deux opérations sont de l'auto-service.
- Seules les compétences actives sont renvoyées et acceptées par le nouveau profil.
- Le compteur bloque l'ajout d'une 31e compétence dans l'interface. Le serveur conserve aussi la limite de 30.
- Le nom reste envoyé à l'ancien endpoint afin de conserver la compatibilité de la page existante et de `/api/users/me/profile`.
- Les IDs déjà présents dans `GET /api/profiles/me` sont utilisés pour initialiser les cases cochées.
- Les codes serveur sont traités comme des codes machine. Le texte visible est toujours choisi dans `messages/fr.json`.
- Un code inattendu ou une réponse réseau reçoit le message français générique avec une action à effectuer.

### 7. Sécurité

- `GET /api/skills` passe par `route({ access: 'any', allowRestricted: true })` et ne renvoie que des objets simples.
- Les bodies restent stricts et le nouveau profil vérifie les IDs dans MongoDB avant écriture.
- Aucun message serveur brut n'est rendu dans le formulaire.
- Les erreurs Zod sont réduites à un code stable et à des noms de champs, ce qui permet le mapping UI sans exposer une formulation interne.
- Les erreurs 401, réseau et codes inconnus sont également traduits côté interface.
- Aucun token, mot de passe ou hash n'est concerné par cette tâche.
- Aucun audit métier supplémentaire n'est nécessaire pour une lecture du référentiel ou une modification de profil libre-service.

### 8. Événements

Aucun événement du bus interne n'est émis ou consommé par T2b.

### 9. Tests

Les tests couvrent :

- route Skills accessible avec une session ;
- route Skills refusée sans session ;
- route Skills accessible à un candidat non embauché ;
- exclusion des compétences inactives ;
- code `UNKNOWN_SKILLS` du nouveau profil ;
- protection des champs serveur du profil ;
- enregistrement historique conservé par `/api/users/me/profile`.

Commandes :

```bash
npm test
npm run test:e2e
```

Vérification navigateur réalisée avec Playwright et axe-core 4.10.2 chargé depuis jsDelivr :

| Thème | Largeur | Résultat axe-core |
|---|---:|---|
| Clair | 390 px | 0 violation |
| Clair | 1440 px | 0 violation |
| Sombre | 390 px | 0 violation |
| Sombre | 1440 px | 0 violation |

Le clavier a également été vérifié sur une page neuve : une case reçoit le focus, la barre espace la coche et le compteur passe à `1 sur 30`. Les lignes de choix mesurent au minimum 44 pixels de haut.

### 10. Comment vérifier à la main

1. Démarrer MongoDB, lancer `npm run seed:skills`, puis démarrer l'application avec `npm run dev`.
2. Ouvrir `/api/docs`, se connecter, puis appeler `GET /api/skills`. Le résultat contient uniquement les compétences actives, triées par catégorie et nom.
3. Se connecter ou s'inscrire comme PM non embauché, ouvrir `/profil` et vérifier les groupes de cases, le compteur et le pré-cochage éventuel.
4. Cocher une compétence puis enregistrer. Le formulaire doit appeler `PATCH /api/profiles/me` avec `skillIds`, sans afficher de message serveur brut.
5. Saisir un téléphone invalide ou dépasser une validation de champ. Le résumé reçoit le focus et un message français apparaît sous le champ concerné.
6. Tester une session expirée ou couper le réseau pendant l'enregistrement. Le formulaire affiche le message français de session ou de connexion, sans afficher la réponse brute.

### 11. Limites connues et suite

- Le référentiel est chargé côté serveur au rendu de `/profil`; aucun chargement progressif ou recherche dans une liste de compétences n'est ajouté en T2b.
- La limite serveur de 30 existait déjà dans le schéma ProfessionalProfile ; T2b ajoute son application visuelle et clavier.
- Le contrat historique `/api/users/me/profile` reste disponible pour les clients existants et continue d'accepter des noms.
- La page ne propose pas encore l'édition des expériences, de la disponibilité ou de la localisation du ProfessionalProfile.
- Les tests axe réalisés couvrent la page profil avec un candidat de test et le référentiel seedé ; ils ne couvrent pas les autres pages de l'application.
