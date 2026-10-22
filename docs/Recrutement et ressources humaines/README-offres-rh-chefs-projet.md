# Offres RH pour chefs de projet

## Objet

Cette modification permet aux ressources humaines de publier des offres de recrutement destinées aux chefs de projet et permet aux chefs de projet embauches de les consulter et de postuler.

## Fonctionnalites ajoutees

### Visibilite pour les chefs de projet

- Une offre creee par un utilisateur `HR_MANAGER` cible automatiquement le role `PROJECT_MANAGER`.
- Une offre est visible dans les offres disponibles uniquement apres sa publication.
- Un chef de projet embauche consulte ces offres depuis `/app/missions/disponibles`.
- Le serveur filtre les offres par statut `OPEN` et par role cible `PROJECT_MANAGER`.
- Les offres destinees aux agents terrain ne sont pas affichees aux chefs de projet.

### Modification par le RH auteur

- Le RH qui a cree l'offre peut modifier une offre au statut `DRAFT`.
- Le RH auteur peut aussi modifier son offre au statut `OPEN`, donc deja publiee.
- Cette modification est limitee aux offres ouvertes ciblees vers les chefs de projet.
- Un autre RH ne peut pas modifier l'offre.
- Un chef de projet ne peut pas modifier l'offre RH.
- Une offre fermee ou pourvue ne peut plus etre modifiee.
- Le role cible, le statut et le compteur de candidatures restent controles par le serveur.

## Fichiers modifies

- `src/lib/offers/service.ts` : autorisation serveur de modifier une offre RH ouverte.
- `src/app/api/offers/[id]/route.ts` : documentation de la regle de modification de l'API.
- `src/app/(app)/app/offres/page.tsx` : transmission de la permission d'edition publiee a l'interface RH.
- `src/components/recruitment/offer-list.tsx` : affichage du bouton Modifier pour les offres RH ouvertes.
- `messages/fr.json` et `messages/en.json` : mise a jour des messages d'erreur.
- `test/offers.e2e.test.ts` : tests de visibilite chef de projet et de modification RH apres publication.

## Validation

- Suite e2e des offres : 6 tests passes.
- Tests des messages : 2 tests passes.
- `git diff --check` : aucune erreur de format detectee.

Le typecheck global contient encore des erreurs preexistantes dans `test/applications.e2e.test.ts`, sans rapport avec cette fonctionnalite.
