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
- Les règles de T1 sont documentées dans [T1-fondations.md](T1-fondations.md). Le champ `careerLevel` et les workflows qui l'exploitent seront raccordés dans les tâches suivantes.

## Avancement

| Tâche | Sujet | État |
|---|---|---|
| T1 | [Fondations : compétences, seed, règles de carrière, fiabilité et bus d'événements](T1-fondations.md) | 2026-10-16, **terminée** |
| T2 | [ProfessionalProfile, compatibilité profil historique et CV public](T2-profil-professionnel.md) | 2026-10-16, **terminée** |
| T3 | [JobOffer, publication et consultation](T3-offres.md) | 2026-10-16, **terminée** |
| T2b | [Profil UI et référentiel de compétences](T2b-profil-ui.md) | 2026-10-16, **terminée** |
| T3b | [Écrans minimaux pour les offres (UI)](T3b-offres-ui.md) | 2026-10-16, **terminée** |
| T4 | Modèle `Application` et dépôt de candidature | À faire |
| T5 | Qualification et traitement des candidatures agents | À faire |
| T6 | Recrutement des chefs de projet par les RH | À faire |
| T7 | Embauche, équipes et affectations | À faire |
| T8 | Suivi des missions et signaux terrain | À faire |
| T9 | Présence, ponctualité et incidents | À faire |
| T10 | Évaluations et notes | À faire |
| T11 | Calcul et historique de la réputation | À faire |
| T12 | Progression `careerLevel` et promotion Chef de projet | À faire |
| T13 | Vues et tableaux de suivi RH | À faire |
| T14 | Notifications et événements métier persistés | À faire |
| T15 | Durcissement, documentation API et validation complète du module | À faire |

Les intitulés des tâches futures servent de feuille de route du module. Une tâche n'est considérée terminée qu'après son code, ses tests et sa documentation associés.

## Références

- [Modification des offres RH pour chefs de projet](README-offres-rh-chefs-projet.md)
- [Fondations T1](T1-fondations.md)
- [Authentification et autorisation](../AUTH.md)
- [Commandes du dépôt](../COMMANDS.md)
