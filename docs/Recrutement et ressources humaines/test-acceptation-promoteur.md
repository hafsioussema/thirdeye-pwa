# Test : accepter un promoteur sur une offre d'emploi

Ce document permet de tester le point 3.1 de la note d'intégration d'Oussema, à la main et avec les tests automatiques.
Il indique aussi l'effet de ce changement sur le travail des autres membres de l'équipe.

État : point 3.1 fait sur `oumayma-rh`, basé sur `main` (`39721a8`), testé dans le navigateur par Oumayma.

## 1. Ce qui a changé

Quand un chef de projet accepte un promoteur, `acceptApplication` appelle maintenant `staffFromOffer`
(`src/lib/teams/staffing.ts`) au lieu de créer les missions lui-même.

| Situation | Avant | Maintenant |
|---|---|---|
| Le promoteur a déclaré un jour où il ne peut pas travailler | L'acceptation pouvait échouer et laisser des missions en base | Le jour est sauté et l'acceptation réussit |
| Offre du lundi au vendredi | Le week-end faisait partie de la mission | Le week-end est un jour de repos |
| Une mission ne peut pas être créée | Les missions déjà créées restaient | Aucune mission ne reste, la candidature ne change pas |
| Offre liée à une campagne | Mission sans lien | Mission liée à l'offre et à la campagne |
| Offre non ouverte | Missions créées puis supprimées | Aucune mission créée, même message d'erreur |

## 2. Préparer le test

### Lancer l'application

Docker Desktop doit être ouvert. Utilise la base locale, jamais le site public.

```bash
cd "/Users/oumaymaayed/next project/thirdeye-pwa"
docker compose up -d mongo
npm run build && PORT=3002 COOKIE_SECURE=false npm start
```

Ouvre `http://localhost:3002`, pas le port 3000 : Docker y sert l'ancienne version. Pour changer de compte, déconnecte-toi :
les fenêtres privées d'un même navigateur partagent la même session.

### Créer les comptes

Mot de passe de test pour tous les comptes créés ici (12 caractères au minimum) : `Test-Thirdeye-2026`.
Il sert uniquement à ces comptes locaux. Ne le réutilise nulle part ailleurs.

| Compte | Nom | E-mail | Comment le créer |
|---|---|---|---|
| RH | RH Test | `rh.test@thirdeye.local` | L'admin le crée dans **Utilisateurs** (`/app/utilisateurs`), puis le RH change son mot de passe temporaire |
| Chef de projet | Karim PM | `karim.pm@thirdeye.local` | `/inscription`, puis le RH l'embauche dans **Candidatures** (`/app/candidatures`) |
| Promoteur 1 | Sarra | `sarra@thirdeye.local` | `/inscription`, puis profil dans `/app/profil` |
| Promoteur 2 | Amine | `amine@thirdeye.local` | `/inscription`, puis profil dans `/app/profil` |
| Promoteur 3 | Lina | `lina@thirdeye.local` | `/inscription`, puis profil dans `/app/profil` |

Sans profil, un promoteur ne peut pas postuler.

### Déclarer les jours où ils ne peuvent pas travailler

À faire **avant** les acceptations : l'application refuse ces jours s'ils tombent sur une mission existante.

Dans `/app/missions`, section **Days I can't work** :

| Promoteur | From | To |
|---|---|---|
| Amine | 17/11/2026 | 17/11/2026 |
| Lina | 07/12/2026 | 11/12/2026 |

### Créer les offres

Avec Karim, dans `/app/offres`, crée et publie ces offres pour des promoteurs.

Pour toutes les offres : du lundi au vendredi seulement (vérifie que samedi et dimanche sont décochés), de 10:00 à 18:00,
niveau minimum le plus bas, sans compétence obligatoire, 50 par jour.

| Offre | Début | Fin | Postes | Scénario |
|---|---|---|---|---|
| Test A | 16/11/2026 | 29/11/2026 | 3 | S1 et S2 |
| Test B | 23/11/2026 | 04/12/2026 | 2 | S3 |
| Test C | 07/12/2026 | 11/12/2026 | 2 | S4 |
| Test D | 14/12/2026 | 18/12/2026 | 2 | S5 |
| Test E | 04/01/2027 | 08/01/2027 | **1** | S6 |

Si tu testes après le 16 novembre 2026, décale toutes les dates du même nombre de **semaines entières**, pour que les
lundis restent des lundis.

## 3. Scénarios

Le promoteur postule depuis `/app/missions/disponibles`. Karim ouvre **View applications** sur l'offre, puis accepte.

Fais les scénarios **dans l'ordre** : S3 dépend de la mission créée en S1.

| # | Action | Message attendu chez Karim | Missions attendues | OK ? |
|---|---|---|---|---|
| **S1** Cas normal | Sarra postule à Test A, Karim accepte | `Applicant accepted.` | Sarra : 16 au 27 nov. (le dernier week-end est exclu) | ☐ |
| **S2** Jour indisponible | Amine postule à Test A, Karim accepte | `Applicant accepted and added to your team (16 Nov, 18 Nov - 27 Nov). Skipped, booked elsewhere or unavailable: 17 Nov.` | Amine : 16 nov., puis 18 au 27 nov. | ☐ |
| **S3** Déjà en mission | Sarra postule à Test B, Karim accepte | `Applicant accepted and added to your team (30 Nov - 4 Dec). Skipped, booked elsewhere or unavailable: 23 Nov - 27 Nov.` | Sarra a en plus : 30 nov. au 4 déc. | ☐ |
| **S4** Aucun jour libre | Lina postule à Test C, Karim accepte | `Applicant accepted. They are booked elsewhere or unavailable on every remaining day (7 Dec - 11 Dec): add them to your team when they are free.` | Lina : aucune mission | ☐ |
| **S5** Offre fermée | Lina postule à Test D, Karim ferme l'offre, puis accepte | `This offer is no longer open.` | Lina : toujours aucune mission | ☐ |
| **S6** Offre pleine | Sarra **et** Amine postulent à Test E. Karim accepte Sarra, puis Amine | Sarra : `Applicant accepted.` Amine : `Cannot accept: all positions are already filled.` | Sarra : 4 au 8 janv. Amine : aucune mission sur ces dates | ☐ |

### Vérifier après les scénarios

| Où | Avec qui | Attendu | OK ? |
|---|---|---|---|
| `/app/teams` | Karim | Les missions du tableau ci-dessus, aux horaires 10:00 à 18:00 | ☐ |
| `/app/missions` | Sarra | Ses 3 missions, pas de travail samedi ni dimanche | ☐ |
| `/app/offres` | Karim | Test A : 2 postes pris sur 3. Test D : fermée, 0 pris. Test E : pleine, 1 pris sur 1 | ☐ |

### Ce qui reste normal à ce stade

- La mission affiche **« No store given »** et n'apparaît pas sur la carte : l'offre n'a pas encore de magasin (point 3.2).
- Le formulaire d'offre ne permet pas de choisir une campagne. Le lien avec la campagne se vérifie donc seulement par
  les tests automatiques.

## 4. Ce que couvrent les tests automatiques

Deux cas sont difficiles à reproduire à la main :

| Cas | Test |
|---|---|
| Une mission ne peut pas être créée : aucune mission, aucun poste pris, candidature toujours `APPLIED` | `test/applications.e2e.test.ts` |
| Mission liée à l'offre et à sa campagne | `test/applications.e2e.test.ts`, `test/workdays.e2e.test.ts` |

```bash
docker compose up -d mongo
npm run typecheck
npm run test:e2e -- test/applications.e2e.test.ts test/workdays.e2e.test.ts
```

Attendu : typage sans erreur et 16 tests réussis sur 16. Ces tests utilisent la base `thirdeye_test`, pas tes données locales.

## 5. Ce qui a déjà été vérifié

| Vérification | Résultat au 7 novembre 2026 |
|---|---|
| S1 à S6, avec ces dates, par appels directs à l'API sur la base de test | Dates, codes de réponse et postes pris conformes |
| Scénarios dans le navigateur (partie 3) | Faits par Oumayma, résultat confirmé |
| `npm run typecheck` | OK |
| `npm test` | 657 OK, 1 ignoré ; `src/lib/campaigns/agreement.test.ts` échoue, problème déjà signalé dans `main` |
| `npm run test:e2e` | 236 OK sur 243 ; les 7 échecs viennent de `test/receipts.e2e.test.ts`, problème déjà signalé dans `main` |
| `test/hours.e2e.test.ts` | A échoué 1 fois sur 3 exécutions complètes, cause inconnue, réussit seul. Il n'utilise pas le code modifié |

## 6. Effet sur le travail de l'équipe

**Personne n'a de travail cassé ni de nouveau conflit.** La fusion a été simulée avec `git merge-tree` : les branches
`emna`, `rayen` et `feat/engagement-module` gardent exactement les conflits qu'elles ont déjà avec `main`, et `saif`
n'en a toujours aucun. Aucune de ces branches ne modifie les fichiers de ce changement, à part `messages/*.json`, où les
deux textes modifiés ne sont pas touchés.

| Personne | Effet | À faire |
|---|---|---|
| **Oussema** (équipes, missions) | Son code `staffFromOffer` est maintenant utilisé. Ses tests passent, `src/lib/teams/staffing.ts` n'est pas modifié | Marquer le point 3.1 comme fait. Voir les deux remarques ci-dessous |
| **Emna** (campagnes, finance) | **Concernée à terme.** Elle bénéficiera du lien avec la campagne, mais seulement si l'offre a une campagne, et le formulaire ne le permet pas encore | Rien de nouveau pour le moment. Garder ses points 3.3 et 3.4. Décider avec Oussema et Oumayma qui ajoute le choix de la campagne |
| **Rayen** (stands, réservations) | Aucun | Rien |
| **Jizel** (engagement) | Aucun : son module ne lit pas les missions | Rien |
| **Saif** (logistique) | Aucun : la logistique ne lit pas les missions | Rien |

### Remarques pour Oussema

1. **Magasin (point 3.2) :** `staffFromOffer` ne transmet aucun magasin à `assign()`. Le point 3.2 demandera donc de
   modifier aussi `src/lib/teams/staffing.ts`.
2. **Notification :** `assign()` prévient le promoteur à chaque mission créée. Si une mission suivante échoue,
   `staffFromOffer` supprime les missions, mais pas la notification déjà envoyée. Constaté en lisant le code, pas reproduit.

### Données existantes

Aucune migration. Les missions déjà créées ne changent pas : seules les acceptations faites après ce changement suivent
les nouvelles règles.

## 7. Après le test

1. Coche les scénarios de la partie 3.
2. Si tout est bon : commit et push sur `oumayma-rh`, puis pull request vers `main`.
3. Préviens Oussema que le point 3.1 est fait, avec les deux remarques de la partie 6.
4. Passe ensuite au champ magasin du point 3.2.

Si un scénario échoue, note son numéro, le message affiché et la capture d'écran.
