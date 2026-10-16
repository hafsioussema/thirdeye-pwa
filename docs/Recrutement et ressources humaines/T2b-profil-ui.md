# T2b - Profil UI et référentiel de compétences

## 1. Objectif

T2b corrige la régression de la page `/profil` introduite par T2 : la saisie libre des compétences est remplacée par une sélection dans le référentiel actif. La tâche reste dans la partie **profils** du module 3 et ne modifie pas le contrat historique de `/api/users/me/profile`.

## 2. Ce qui a été réalisé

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

## 3. Fichiers créés et modifiés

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

## 4. Modèles de données

| Élément | Type et contrainte |
|---|---|
| Référentiel `Skill` | Modèle existant, lecture des documents `isActive: true` uniquement |
| Réponse compétence | Objet simple `{ id, name, category }` |
| `skillIds` du nouveau profil | Tableau d'IDs `Skill`, dédoublonné, maximum 30, vérifié actif côté service |
| Ancien `skills` utilisateur | Contrat historique en `string[]`, utilisé uniquement par `/api/users/me/profile` |
| Erreur Zod | `{ message, code: "VALIDATION_ERROR", fields }`, le message reste réservé au serveur |

Aucun nouveau champ MongoDB n'est ajouté par T2b.

## 5. Endpoints

| Méthode | Chemin | Rôles autorisés | `allowRestricted` | Portée appliquée | Codes d'erreur principaux |
|---|---|---|---|---|---|
| GET | `/api/skills` | tout rôle authentifié | oui | Référentiel actif global | 401 si non connecté |
| GET | `/api/profiles/me` | `PROJECT_MANAGER`, `SALES_PROMOTER` | oui | Principal courant | 401, 403 selon le rôle |
| PATCH | `/api/profiles/me` | `PROJECT_MANAGER`, `SALES_PROMOTER` | oui | Principal courant | 400 `UNKNOWN_SKILLS` ou `VALIDATION_ERROR`, 401 |
| PATCH | `/api/users/me/profile` | `PROJECT_MANAGER`, `SALES_PROMOTER` | oui | Principal courant, contrat historique inchangé | 400, 401 |

La page charge directement les services côté serveur pour son rendu initial, puis son formulaire utilise le nouveau contrat `skillIds` pour enregistrer les compétences.

## 6. Règles métier et décisions

- Un candidat non embauché peut lire le référentiel et modifier son profil, car ces deux opérations sont de l'auto-service.
- Seules les compétences actives sont renvoyées et acceptées par le nouveau profil.
- Le compteur bloque l'ajout d'une 31e compétence dans l'interface. Le serveur conserve aussi la limite de 30.
- Le nom reste envoyé à l'ancien endpoint afin de conserver la compatibilité de la page existante et de `/api/users/me/profile`.
- Les IDs déjà présents dans `GET /api/profiles/me` sont utilisés pour initialiser les cases cochées.
- Les codes serveur sont traités comme des codes machine. Le texte visible est toujours choisi dans `messages/fr.json`.
- Un code inattendu ou une réponse réseau reçoit le message français générique avec une action à effectuer.

## 7. Sécurité

- `GET /api/skills` passe par `route({ access: 'any', allowRestricted: true })` et ne renvoie que des objets simples.
- Les bodies restent stricts et le nouveau profil vérifie les IDs dans MongoDB avant écriture.
- Aucun message serveur brut n'est rendu dans le formulaire.
- Les erreurs Zod sont réduites à un code stable et à des noms de champs, ce qui permet le mapping UI sans exposer une formulation interne.
- Les erreurs 401, réseau et codes inconnus sont également traduits côté interface.
- Aucun token, mot de passe ou hash n'est concerné par cette tâche.
- Aucun audit métier supplémentaire n'est nécessaire pour une lecture du référentiel ou une modification de profil libre-service.

## 8. Événements

Aucun événement du bus interne n'est émis ou consommé par T2b.

## 9. Tests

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

## 10. Comment vérifier à la main

1. Démarrer MongoDB, lancer `npm run seed:skills`, puis démarrer l'application avec `npm run dev`.
2. Ouvrir `/api/docs`, se connecter, puis appeler `GET /api/skills`. Le résultat contient uniquement les compétences actives, triées par catégorie et nom.
3. Se connecter ou s'inscrire comme PM non embauché, ouvrir `/profil` et vérifier les groupes de cases, le compteur et le pré-cochage éventuel.
4. Cocher une compétence puis enregistrer. Le formulaire doit appeler `PATCH /api/profiles/me` avec `skillIds`, sans afficher de message serveur brut.
5. Saisir un téléphone invalide ou dépasser une validation de champ. Le résumé reçoit le focus et un message français apparaît sous le champ concerné.
6. Tester une session expirée ou couper le réseau pendant l'enregistrement. Le formulaire affiche le message français de session ou de connexion, sans afficher la réponse brute.

## 11. Limites connues et suite

- Le référentiel est chargé côté serveur au rendu de `/profil`; aucun chargement progressif ou recherche dans une liste de compétences n'est ajouté en T2b.
- La limite serveur de 30 existait déjà dans le schéma ProfessionalProfile ; T2b ajoute son application visuelle et clavier.
- Le contrat historique `/api/users/me/profile` reste disponible pour les clients existants et continue d'accepter des noms.
- La page ne propose pas encore l'édition des expériences, de la disponibilité ou de la localisation du ProfessionalProfile.
- Les tests axe réalisés couvrent la page profil avec un candidat de test et le référentiel seedé ; ils ne couvrent pas les autres pages de l'application.
