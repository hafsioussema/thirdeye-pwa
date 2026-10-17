# T3b - Écrans minimaux pour les offres

## 1. Objectif

T3b ajoute les interfaces utilisateur minimales permettant d'exploiter l'API des offres livrée en T3. La tâche couvre la création, l'édition, la publication et la fermeture d'offres pour les Project Managers et HR Managers, ainsi que la consultation et le filtrage des offres disponibles pour les Sales Promoters et Project Managers. Aucune modification n'est apportée aux routes API existantes.

## 2. Ce qui a été réalisé

- Ajout de l'espace de noms `recruitment.offers` dans `messages/fr.json` avec tous les textes : titres, formulaires, statuts, actions, filtres, erreurs et catégories.
- Création du composant `OfferForm` pour la création et l'édition d'offres en brouillon avec validation côté client, gestion des compétences par catégorie, sélection des jours de la semaine, conversion TND vers centimes et messages d'erreur mappés.
- Création de la page `/app/offres` pour PM et HR avec le composant `OfferList` affichant les offres, permettant création/édition en brouillon, publication et fermeture avec confirmations, états vide/chargement/erreur et badges de statut colorés.
- Création de la page `/app/missions/disponibles` pour SP et PM avec le composant `AvailableOffers` offrant filtres ville/compétence/rémunération, pagination par curseur, détails extensibles et bouton Postuler désactivé (T4).
- Ajout des entrées de navigation : "offers" (Mes offres) pour HR_MANAGER et PROJECT_MANAGER, "available" (Offres disponibles) pour PROJECT_MANAGER et SALES_PROMOTER.
- Nettoyage de la mention "429 non applicable" dans le tableau des endpoints de T3-offres.md.

Volontairement hors périmètre : aucune modification des routes API, aucun bouton Postuler fonctionnel (reporté à T4), aucune page de détail dédiée pour une offre individuelle.

## 3. Fichiers créés et modifiés

| Chemin | Rôle |
|---|---|
| `messages/fr.json` | Ajout de l'espace de noms `recruitment.offers.*` avec tous les textes français |
| `src/components/recruitment/offer-form.tsx` | Formulaire de création/édition d'offres avec validation et conversion TND/centimes |
| `src/components/recruitment/offer-list.tsx` | Liste des offres propriétaires avec actions publier/fermer et formulaire en modal |
| `src/components/recruitment/available-offers.tsx` | Liste des offres ouvertes avec filtres et détails extensibles |
| `src/app/(app)/app/offres/page.tsx` | Page des offres pour PM/HR |
| `src/app/(app)/app/missions/disponibles/page.tsx` | Page des offres disponibles pour SP/PM |
| `src/lib/nav.ts` | Ajout des entrées "offers" et "available" dans la navigation par rôle |
| `docs/Recrutement et ressources humaines/T3-offres.md` | Nettoyage de la ligne 429 dans le tableau des endpoints |

## 4. Modèles de données

Aucun modèle de données n'a été ajouté ou modifié. T3b utilise les schémas et modèles existants de T3.

## 5. Endpoints

Aucun endpoint n'a été ajouté. T3b consomme les routes suivantes livrées en T3 :

| Méthode | Chemin | Utilisé par |
|---|---|---|
| POST | `/api/offers` | `OfferForm` en mode création |
| GET | `/api/offers` | `OfferList` pour charger les offres propriétaires |
| GET | `/api/offers/:id` | Non utilisé en T3b (lecture implicite via liste) |
| PATCH | `/api/offers/:id` | `OfferForm` en mode édition |
| POST | `/api/offers/:id/publish` | `OfferList` pour publier une offre |
| POST | `/api/offers/:id/close` | `OfferList` pour fermer une offre |
| GET | `/api/offers/open` | `AvailableOffers` pour charger les offres ouvertes avec filtres |
| GET | `/api/skills` | `OfferForm` et `AvailableOffers` pour le référentiel de compétences |

## 6. Règles métier et décisions

- Le rôle cible (`targetRole`) n'est jamais saisi par l'utilisateur : il est calculé côté serveur en fonction du rôle du principal (PM publie pour SP, HR publie pour PM).
- La rémunération est saisie en dinars tunisiens (TND) avec trois décimales et convertie en centimes entiers avant envoi au serveur.
- Les compétences sont organisées par catégories (TERRAIN, VENTE, ANIMATION, GESTION, LOGISTIQUE, LANGUES) comme dans le profil.
- Les jours de la semaine sont sélectionnés via des cases à cocher avec libellés français complets.
- Une offre ne peut être modifiée que lorsqu'elle est en statut `DRAFT`. Les champs sont désactivés sinon, avec une explication textuelle.
- La publication et la fermeture nécessitent une confirmation utilisateur via `confirm()` natif.
- Les erreurs serveur sont mappées vers des messages français explicites indiquant la cause et l'action à entreprendre.
- Les filtres de recherche (ville, compétence, rémunération minimale) sont appliqués côté serveur ; l'interface soumet les filtres actifs et affiche les résultats paginés.
- Le bouton "Postuler" est présent mais désactivé avec un titre indiquant "(T4)" pour signaler qu'il sera implémenté dans la tâche suivante.

## 7. Sécurité

- Tous les appels API utilisent `credentials: 'same-origin'` pour envoyer les cookies de session.
- Les identifiants et le rôle ne sont jamais stockés côté client : seule la session cookie porte l'authentification.
- Les erreurs 401 et 403 sont mappées vers des messages génériques sans révéler de détails internes.
- Les champs sensibles (`ownerId`, `targetRole`, `status`, `publishedAt`, `closedAt`) ne sont jamais acceptés dans les formulaires et sont gérés exclusivement par le serveur.
- La conversion TND vers centimes utilise `Math.round()` pour éviter les erreurs de précision flottante.

## 8. Événements

T3b ne consomme ni n'émet d'événements. Les événements `job.published` et les audits sont émis par le serveur en T3.

## 9. Tests

Les tests de T3b couvrent uniquement le build et les vérifications statiques :

- `npm run lint` : ✓ passe sans erreur
- `npm run typecheck` : ✓ passe après correction des types `ReturnType<typeof useTranslations<"recruitment.offers">>` dans `OfferCardProps` et `OfferDetailProps`
- `npm test` : ✓ 46 tests unitaires passent (aucun test UI ajouté en T3b)
- `npm run test:e2e` : tests e2e de T3 inchangés, démarrage vérifié

Corrections apportées :
- Remplacement de `(key: string, params?: Record<string, unknown>) => string` par `ReturnType<typeof useTranslations<"recruitment.offers">>` dans les props de `OfferCard` et `OfferDetail` pour respecter le typage strict de `next-intl`.

Les tests e2e existants de T3 (création, publication, fermeture, filtrage, portée) restent valides et ne sont pas modifiés.

## 10. Écrans et parcours de test

### Page `/app/offres` (PM/HR embauchés)

**Rôles autorisés** : `PROJECT_MANAGER`, `HR_MANAGER` embauchés

**Parcours de test** :
1. Se connecter comme PM embauché.
2. Accéder à `/app/offres` via la navigation "Mes offres".
3. État vide : vérifier l'affichage "Aucune offre pour le moment" avec le bouton "Créer une offre".
4. Cliquer sur "Créer une offre" : vérifier l'affichage du formulaire avec tous les champs (titre, description, nombre de postes, ville, dates, jours, horaires, rémunération en TND, unité, palier minimum, compétences par catégorie).
5. Remplir le formulaire avec des données valides (ex : titre "Animateur rayon", 5 postes, ville "Tunis", dates cohérentes, jours lundi-vendredi, 9h-17h, 15.000 TND/jour, palier BEGINNER, 3 compétences).
6. Soumettre : vérifier le retour à la liste avec la nouvelle offre en statut "Brouillon" (badge bleu).
7. Vérifier l'affichage du badge "Offre pour les agents terrain" sous le titre.
8. Cliquer sur "Modifier" : vérifier le retour au formulaire pré-rempli.
9. Modifier le titre et soumettre : vérifier la mise à jour.
10. Cliquer sur "Publier l'offre" : confirmer, vérifier le passage en statut "Ouverte" (badge vert).
11. Vérifier que le bouton "Modifier" est désactivé avec un titre explicatif.
12. Cliquer sur "Fermer l'offre" : confirmer, vérifier le passage en statut "Fermée" (badge gris).
13. Se déconnecter et se connecter comme HR embauché.
14. Créer une offre : vérifier le badge "Offre pour les chefs de projet".

**Résultat attendu** : toutes les actions fonctionnent, les statuts et badges sont corrects, les offres PM ciblent les agents et les offres RH ciblent les PM, les formulaires valident et convertissent correctement.

### Page `/app/missions/disponibles` (SP/PM embauchés)

**Rôles autorisés** : `SALES_PROMOTER`, `PROJECT_MANAGER` embauchés

**Parcours de test** :
1. Se connecter comme SP embauché.
2. Accéder à `/app/missions/disponibles` via la navigation "Offres disponibles".
3. Vérifier l'affichage du formulaire de filtres (ville, compétence, rémunération minimale) et du bouton "Rechercher".
4. Vérifier l'affichage des offres ouvertes ciblant `SALES_PROMOTER` (publiées par des PM).
5. Cliquer sur une offre pour développer le détail : vérifier l'affichage complet (période, horaires, jours, rémunération, niveau requis, compétences avec badges).
6. Vérifier que le bouton "Postuler" est présent mais désactivé.
7. Saisir un filtre ville (ex : "Tunis") et cliquer sur "Rechercher" : vérifier le filtrage.
8. Sélectionner une compétence et saisir une rémunération minimale : vérifier le filtrage cumulé.
9. Cliquer sur "Réinitialiser" : vérifier le retour à la liste complète.
10. Si plus de 20 offres, vérifier l'affichage du bouton "Charger plus" et la pagination par curseur.
11. Se déconnecter et se connecter comme PM embauché.
12. Accéder à `/app/missions/disponibles` : vérifier l'affichage des offres ciblant `PROJECT_MANAGER` (publiées par des RH).

**Résultat attendu** : les offres affichées correspondent au rôle du lecteur, les filtres fonctionnent, la pagination charge les offres suivantes, le bouton Postuler est désactivé.

### Cas d'erreur

**PM non embauché** :
1. Se connecter comme PM candidat (non embauché).
2. Tenter d'accéder à `/app/offres` : vérifier la redirection vers `/profil`.

**Compétences inconnues** :
1. En tant que PM, créer une offre avec des compétences valides.
2. Publier l'offre.
3. Supprimer une compétence du référentiel (script admin).
4. Tenter de modifier l'offre en gardant la compétence supprimée : vérifier l'erreur "Une ou plusieurs compétences sont invalides ou inactives".

**Dates incohérentes** :
1. Créer une offre avec `endDate` < `startDate` : vérifier le rejet 400 côté serveur et l'affichage du message d'erreur de validation.

**Double publication** :
1. Publier une offre.
2. Tenter de la publier à nouveau : vérifier le message "Cette offre est déjà publiée".

## 11. Comment vérifier à la main

1. Démarrer MongoDB avec `docker compose up -d mongo`.
2. Charger les compétences avec `npm run seed:skills`.
3. Démarrer l'application avec `npm run dev`.
4. Créer un compte PM via `/inscription` ou utiliser un PM existant embauché.
5. Se connecter et accéder à "Mes offres" dans la navigation.
6. Créer une offre en brouillon, la publier, vérifier qu'elle apparaît dans "Offres disponibles" pour un agent.
7. Se connecter comme agent et vérifier la visibilité de l'offre avec les filtres.
8. Vérifier les badges de statut en clair et en sombre.
9. Vérifier l'accessibilité : focus visible, navigation clavier complète, targets >= 44px, pas de couleur seule pour le statut (badge avec texte).
10. Vérifier la responsivité : formulaire en 1 colonne < 640px, 2 colonnes >= 640px, liste lisible à 390px sans scroll horizontal.

## 12. Limites connues et suite

- Le bouton "Postuler" est désactivé : la fonctionnalité de candidature sera livrée en T4 (modèle `Application`, routes de candidature, matching et suggestions).
- Aucune page de détail dédiée `/app/offres/[id]` : le détail s'affiche en extension inline dans la liste des offres disponibles et en modal dans la liste propriétaire. Une page dédiée pourra être ajoutée en T4 ou T5 si nécessaire.
- Les filtres de distance géographique (`near`, `maxKm`) sont supportés par l'API mais non exposés dans l'interface : ils pourront être ajoutés en T4 avec géolocalisation.
- Aucun test UI automatisé (Playwright, Vitest UI) : les parcours sont vérifiés manuellement. Les tests e2e de T3 couvrent les routes API.
- Les confirmations utilisent `confirm()` natif : un composant modal personnalisé pourra être ajouté dans une passe de finition (T14).
- La conversion TND/centimes suppose 1 TND = 1000 millimes, cohérente avec les conventions monétaires tunisiennes. Si le projet change d'unité monétaire, ajuster le facteur dans `OfferForm` et `AvailableOffers`.
- Les textes de navigation ("Mes offres", "Offres disponibles") sont génériques : ils pourront être affinés en fonction du retour utilisateur.
