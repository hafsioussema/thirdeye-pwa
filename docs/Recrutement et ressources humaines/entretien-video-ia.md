# Entretien vidéo avec l'IA

Avant de décider sur une candidature, le chef de projet peut demander à l'agent terrain de passer un **entretien
vidéo en différé** : l'IA pose 3 questions, l'agent répond face caméra quand il veut, puis le chef de projet lit
l'analyse de l'IA et **regarde les vidéos** avant de décider. C'est le premier des deux entretiens prévus : le second,
humain, se fait ensuite avec le chef de projet (voir [Suite prévue](#11-suite-prévue)).

Solution **100 % gratuite** : le navigateur (caméra, micro, enregistrement, lecture vocale) et l'offre gratuite de
**Groq**, déjà utilisée par le projet (`GROQ_API_KEY`).

## Sommaire

1. [Parcours](#1-parcours)
2. [Langue de l'entretien](#2-langue-de-lentretien)
3. [Vidéo, audio et limites de Vercel](#3-vidéo-audio-et-limites-de-vercel)
4. [L'IA : questions, transcription, analyse](#4-lia--questions-transcription-analyse)
5. [Ce que l'IA évalue, et ce qu'elle n'évalue jamais](#5-ce-que-lia-évalue-et-ce-quelle-névalue-jamais)
6. [Entité `AiInterview`](#6-entité-aiinterview)
7. [API](#7-api)
8. [Règles métier et sécurité](#8-règles-métier-et-sécurité)
9. [Fichiers](#9-fichiers)
10. [Tests et vérification](#10-tests-et-vérification)
11. [Suite prévue](#11-suite-prévue)

---

## 1. Parcours

```
Chef de projet                      Agent terrain                       Serveur
──────────────                      ─────────────                       ───────
Ouvre une candidature
« Prepare an AI video interview » ────────────────────────────────────▶ Groq écrit 3 questions
Relit, modifie, ajoute ou retire        (rien n'est encore enregistré)     à partir de l'offre
des questions
« Send to the agent » ─────────────▶ Notification « Entretien vidéo
                                    à passer »
                                    Mes candidatures → « Passer
                                    l'entretien »
                                    Consentement, test caméra et micro
                                    Pour chaque question :
                                      l'IA lit la question à voix haute
                                      60 s pour réfléchir
                                      2 min de réponse filmée ───────▶ Vidéo stockée (GridFS)
                                                                        Groq Whisper transcrit
                                    « Merci, vos réponses sont
                                    envoyées »                  ───────▶ Groq analyse les réponses
Notification « Entretien vidéo  ◀───────────────────────────────────── 
terminé : note 72/100 »
Lit l'analyse, regarde les vidéos
Shortlist / Accept / Reject (décision humaine)
```

### Côté chef de projet (page des candidatures d'une offre d'emploi)

- Sur une candidature `APPLIED` ou `SHORTLISTED` : bouton **« Prepare an AI video interview »**.
- **Relecture des questions avant l'envoi** : l'IA propose 3 questions, que le chef de projet peut **modifier**,
  **compléter** (6 questions au plus) ou **retirer**, ou faire **réécrire par l'IA**. Tant qu'il n'a pas cliqué sur
  **« Send to the agent »**, rien n'est enregistré et l'agent n'est pas prévenu. Chaque question doit faire au moins
  10 caractères.
- Sur la carte de la candidature, à côté du statut : une **étiquette** visible sans ouvrir la carte (« AI interview sent », « in progress », « AI interview: 60/100 », « to re-run » ou « expired »).
- Pendant l'entretien : « Video interview sent » puis « in progress », avec le nombre de réponses et la date limite.
- Une fois terminé : la **note sur 100**, la synthèse, les 5 critères sur 5, les points forts, les points à vérifier,
  les **questions à poser à l'entretien humain**, puis pour chaque question la **vidéo**, la transcription et la note.
- Si l'entretien expire sans être terminé, le chef de projet peut en envoyer un nouveau.

### Côté agent (page `/app/entretien-ia/[id]`)

1. **Présentation** : nombre de questions, temps de réflexion et de réponse, une seule tentative, date limite.
2. **Consentement** obligatoire : réponses enregistrées en vidéo et analysées par une IA, le chef de projet regarde et
   décide, l'IA n'évalue que le contenu des réponses.
3. **Test de la caméra et du micro** : aperçu de la caméra (en miroir).
4. **Chaque question** :
   - **écrite** dans un encadré bleu et **lue à voix haute** par le navigateur (voix française), avec l'indication
     « L'IA lit la question… » et un bouton « Réécouter la question » ;
   - la question **reste affichée pendant toute la réponse** : à gauche de la caméra sur ordinateur, au-dessus de la
     caméra sur téléphone (la page défile seule jusqu'à la question, caméra réduite pour garder les boutons visibles) ;
   - **60 secondes** de réflexion, bouton « Répondre maintenant » pour commencer plus tôt ;
   - **2 minutes** d'enregistrement au plus, badge rouge « Enregistrement », bouton « Terminer ma réponse » ;
   - une **seule tentative**. Après un rechargement de page, l'agent retrouve la question en cours avec le temps
     restant.
5. **Fin** : « Merci, vos réponses sont envoyées ».

Sans caméra (refusée ou absente), l'entretien se fait en **audio seulement**, avec un message qui le dit.

## 2. Langue de l'entretien

L'**entretien se passe en français**, mais les **écrans sont en anglais** : depuis l'intégration avec le module
équipes, l'espace agent et l'espace chef de projet sont en anglais (`src/i18n/locale.ts`).

| Élément | Langue |
|---|---|
| Écrans de l'agent et du chef de projet, notifications | Anglais |
| Questions écrites par l'IA et lecture à voix haute | Français (voix `fr-FR` du navigateur) |
| Transcription Whisper | Français imposé (`language: fr`) |
| Analyse de l'IA | Français |

L'écran de présentation et la notification préviennent l'agent : « The interview is in French ». Les dates suivent la
langue de l'écran.

Une réponse en **anglais** ou en **arabe** n'est pas bien transcrite aujourd'hui, car Whisper attend du français.
Évolution possible : laisser le chef de projet choisir la langue de l'entretien (français, anglais, arabe) lors de
l'invitation, et l'utiliser pour les questions, la voix, la transcription et l'analyse. Whisper reconnaît l'arabe
standard ; le dialecte tunisien reste moins bien reconnu.

## 3. Vidéo, audio et limites de Vercel

Le projet sera déployé sur Vercel, qui refuse les requêtes de plus de **4,5 Mo**. Le navigateur enregistre donc
**deux fichiers en même temps** pour chaque réponse :

| Enregistrement | Format | Débit | Taille pour 2 min |
|---|---|---|---|
| **Vidéo** (caméra et micro) | WebM VP8 et Opus (Chrome, Firefox, Android) ou MP4 (Safari, iPhone) | 200 kbit/s image, 32 kbit/s son | environ **2,9 Mo** (mesuré) |
| Copie audio | WebM Opus, MP4 ou Ogg | 32 kbit/s | environ 0,5 Mo |

- La **vidéo** est envoyée si elle fait moins de 3,9 Mo, ce qui est le cas en pratique.
- Si elle est trop lourde, ou s'il n'y a pas de caméra, c'est la **copie audio** qui est envoyée.
- Une réponse est envoyée **dès qu'elle est terminée** (une requête par réponse), et transcrite tout de suite : chaque
  requête reste courte, dans le délai des fonctions Vercel.
- Les fichiers sont stockés dans **MongoDB GridFS** (bucket `aiInterviewAnswers`), car Vercel n'a pas de disque
  permanent.
- Le lecteur vidéo du chef de projet peut **avancer et reculer** : la route renvoie le fichier par morceaux (`Range`).

## 4. L'IA : questions, transcription, analyse

Les trois étapes passent par la clé Groq gratuite déjà présente. Chacune a une **solution de secours**, pour que
l'entretien ne soit jamais bloqué (clé absente, quota atteint, Groq indisponible).

| Étape | Outil gratuit | Secours |
|---|---|---|
| **Questions** | Groq, modèle `openai/gpt-oss-120b` (via le Vercel AI SDK, réponse structurée) | Banque de 3 questions : motivation, expérience sur la première compétence demandée, mise en situation |
| **Transcription** | **Groq Whisper** (`whisper-large-v3-turbo`), qui lit directement le son d'une vidéo | Ce que le navigateur a entendu pendant la réponse (reconnaissance vocale de Chrome, Edge, Android) |
| **Analyse** | Groq, modèle `openai/gpt-oss-120b`, avec une grille de notation | Notes calculées sur la longueur des réponses, avec le badge « Scores without AI » |

**Détails :**

- **Questions** : 3 questions à l'oral, en français, auxquelles on répond en 2 minutes. Interdit : vie privée, santé,
  religion, famille, origine.
- **Bruit pris pour de la parole** : sur un enregistrement sans parole (silence, bip), Whisper invente parfois une
  phrase vue dans ses données d'entraînement (« Sous-titrage ST' 501 », « Merci d'avoir regardé »…). Ces phrases sont
  reconnues et remplacées par une réponse vide (`WHISPER_NOISE`).
- **Données envoyées à l'IA** : l'offre (titre, description, compétences, niveau) et le **texte** des réponses.
  Jamais le nom, l'e-mail, le téléphone, ni la vidéo pour l'analyse.
- **Panne de transcription** : Whisper est rappelé jusqu'à 3 fois (coupure réseau, délai dépassé, quota, erreur
  serveur), puis une dernière fois avant l'analyse. Si la transcription échoue quand même, la réponse est marquée
  `FAILED` : ce n'est **pas** une absence de réponse. L'analyse est alors `incomplete`, sans aucune note, et le chef de
  projet voit « Transcription unavailable » et le bouton **« Re-run the analysis »**, qui repart des vidéos conservées.
  Le même bouton apparaît quand l'IA d'analyse était indisponible (`source: RULES`).
- **Quotas** : l'offre gratuite de Groq limite les jetons par minute et par jour. Plusieurs appels très rapprochés
  peuvent dépasser la limite par minute : la solution de secours prend alors le relais (vu pendant les tests).

## 5. Ce que l'IA évalue, et ce qu'elle n'évalue jamais

**Évalué** (sur la transcription), de 1 à 5 :

| Critère | Signification |
|---|---|
| Pertinence (`relevance`) | La réponse correspond à la question |
| Compétences (`skills`) | Compétences démontrées par rapport à celles demandées par l'offre |
| Exemples (`examples`) | Situations concrètes, résultats |
| Clarté (`clarity`) | Réponse structurée et compréhensible |
| Motivation (`motivation`) | Intérêt pour la mission |

S'y ajoutent une **note par question** avec un commentaire, une **note globale sur 100**, une synthèse, les points
forts, les points à vérifier et 2 à 4 **questions pour l'entretien humain**.

**Jamais évalué** : le visage, les émotions, la voix, l'accent, la grammaire orale, le genre, l'âge ou l'origine. Les
erreurs de reconnaissance vocale ne sont pas reprochées au candidat. L'**AI Act** européen interdit la reconnaissance
des émotions dans le cadre du travail et du recrutement, et les décisions de recrutement entièrement automatisées
posent problème : ici **l'IA aide, le chef de projet décide**.

## 6. Entité `AiInterview`

Fichier : `src/models/AiInterview.ts`. Un entretien par candidature (un nouveau seulement après expiration).

| Champ | Type | Règle |
|---|---|---|
| `applicationId` | référence `Application` | la candidature concernée |
| `offerId` | référence `JobOffer` | l'offre d'emploi |
| `candidateId` | référence `User` | l'agent |
| `invitedBy` | référence `User` | le chef de projet propriétaire de l'offre |
| `questions[]` | `text`, `prepSeconds`, `answerSeconds` | 1 à 6 questions (3 par défaut, 60 s et 120 s) |
| `answers[]` | `index`, `openedAt`, `answeredAt`, `mediaFileId`, `mimeType`, `durationSeconds`, `transcript`, `transcriptSource` | `transcriptSource` : `WHISPER`, `BROWSER`, `NONE` (rien entendu) ou `FAILED` (transcription impossible) |
| `analysis` | `criteria`, `perQuestion[]`, `overall`, `summary`, `strengths[]`, `concerns[]`, `followUps[]`, `source`, `model`, `analyzedAt` | `source` : `AI` ou `RULES` (secours) ; `incomplete` : des réponses n'ont pas pu être transcrites, notes sans valeur |
| `status` | `INVITED` → `IN_PROGRESS` → `ANALYZED`, ou `EXPIRED` | `EXPIRED` est posé à la lecture, sans tâche planifiée |
| `consentAt` | date | date du consentement de l'agent |
| `expiresAt` | date | 3 jours, jamais après le début de la mission, au moins 2 heures |

Index : `(applicationId, createdAt)`, `(offerId)`, `(candidateId, status)`.

Deux types de notification sont ajoutés à `Notification` : `AI_INTERVIEW_INVITED` (pour l'agent) et
`AI_INTERVIEW_COMPLETED` (pour le chef de projet).

## 7. API

Toutes les routes passent par `route()` (rôles, validation Zod, documentation Swagger sur `/api/docs`).

| Méthode | Route | Accès | Rôle |
|---|---|---|---|
| `POST` | `/api/ai-interviews/questions` | chef de projet propriétaire de l'offre | Brouillon des questions écrites par l'IA, à relire (rien n'est enregistré) |
| `POST` | `/api/ai-interviews` | chef de projet propriétaire de l'offre | Inviter (201) avec les questions relues (`questions`, 1 à 6), ou des questions IA écrites sur le moment |
| `GET` | `/api/ai-interviews?offerId=` | chef de projet propriétaire | Entretiens d'une offre avec transcriptions et analyse |
| `GET` | `/api/ai-interviews/me` | agent | Mes entretiens à passer ou passés |
| `GET` | `/api/ai-interviews/[id]` | l'agent concerné, ou le chef de projet propriétaire | Progression (agent) ou résultats (chef de projet) |
| `POST` | `/api/ai-interviews/[id]/start` | agent | Consentement (`{ "consent": true }`) et démarrage |
| `POST` | `/api/ai-interviews/[id]/next` | agent | Ouvre la question suivante et lance ses minuteurs |
| `POST` | `/api/ai-interviews/[id]/answers/[index]` | agent | Envoie la réponse : `media`, `kind` (`video` ou `audio`), `durationSeconds`, `transcript` |
| `POST` | `/api/ai-interviews/[id]/reanalyze` | chef de projet propriétaire | Refait les transcriptions manquantes et l'analyse, après une panne |
| `GET` | `/api/ai-interviews/[id]/answers/[index]/media` | chef de projet propriétaire | La vidéo (ou l'audio) d'une réponse, avec `Range` |

**Codes d'erreur :** `INVALID_STATUS`, `ALREADY_INVITED`, `NOT_STARTED`, `NOT_OPEN`, `TIME_UP`, `EXPIRED`,
`FINISHED`, `NOT_FINISHED`, `ALREADY_ANALYZED`, `MEDIA_TOO_LARGE` (413), `MEDIA_FORMAT` (400).

## 8. Règles métier et sécurité

- **Qui invite** : seul le chef de projet **propriétaire de l'offre**, sur une candidature `APPLIED` ou `SHORTLISTED`
  (sinon 404 ou 409). Un chef de projet pas encore embauché est bloqué (403).
- **Qui voit quoi** :
  - l'agent ne voit que **son** entretien, jamais l'analyse ;
  - les questions sont révélées **une par une**, au moment où l'agent les ouvre ;
  - les vidéos ne sont visibles que par le chef de projet propriétaire de l'offre.
- **Temps vérifié par le serveur** : chaque question garde l'heure où elle a été ouverte (`openedAt`). Une réponse
  arrivée après 60 s + 120 s + 90 s de marge est refusée (`TIME_UP`), et une question laissée ouverte trop longtemps
  est fermée sans réponse.
- **Une seule tentative** : une réponse déjà envoyée ne peut pas être remplacée (`NOT_OPEN`). Les mises à jour sont
  gardées par l'état de la base, pour que deux onglets ne répondent pas deux fois.
- **Fichiers contrôlés** : le format est vérifié par les premiers octets (WebM, MP4, Ogg, MP3), pas par le nom ni le
  type annoncé, et la taille est limitée à 4 Mo.
- **Consentement** enregistré (`consentAt`) avant tout enregistrement.
- **Contexte sécurisé** : la caméra et le micro exigent HTTPS ou `localhost`, comme le mode hors ligne.

## 9. Fichiers

| Rôle | Fichier |
|---|---|
| Entité | `src/models/AiInterview.ts` |
| Questions, transcription, analyse et secours | `src/lib/ai-interviews/ai.ts` |
| Règles métier, stockage GridFS, notifications | `src/lib/ai-interviews/service.ts` |
| Validation (Zod) et réponses de l'API | `src/lib/ai-interviews/schemas.ts` |
| Routes | `src/app/api/ai-interviews/**/route.ts` (9 fichiers) |
| Page de l'agent | `src/app/(app)/app/entretien-ia/[id]/page.tsx` |
| Salle d'entretien (caméra, voix, minuteurs, enregistrement) | `src/components/ai-interviews/ai-interview-room.tsx` |
| Bloc « Entretiens vidéo » de Mes candidatures | `src/components/ai-interviews/my-ai-interviews.tsx`, `src/app/(app)/app/mes-candidatures/page.tsx` |
| Panneau du chef de projet | `src/components/ai-interviews/ai-interview-panel.tsx`, `src/components/recruitment/offer-applications-list.tsx` |
| Notifications | `src/models/Notification.ts` |
| Documentation API | `src/lib/openapi/registry.ts` |
| Traductions | `messages/fr.json`, `messages/en.json` (`aiInterview`) |

## 10. Tests et vérification

- `src/lib/ai-interviews/transcribe.test.ts` (4 tests, Groq simulé) : nouvelles tentatives, abandon, fichier refusé,
  analyse sans note quand une transcription manque.
- `test/ai-interviews.e2e.test.ts` (7 tests) :
  - panne de transcription : réponses `FAILED`, aucune note, notification sans score, puis reprise depuis les vidéos
    avec « Re-run the analysis », droits d'accès, pas de reprise d'une analyse IA complète ;
  - relecture des questions : le brouillon n'enregistre rien et ne prévient personne, les questions modifiées sont
    celles envoyées, questions vides, trop courtes ou trop nombreuses refusées ;
  - parcours complet : invitation, consentement obligatoire, reprise après rechargement, une seule tentative, réponse
    vidéo, réponse audio, réponse vide, analyse, notifications, vidéo servie par morceaux, accès refusé à l'agent ;
  - fichier qui n'est ni vidéo ni audio refusé ;
  - question laissée trop longtemps fermée sans réponse, entretien expiré, nouvelle invitation possible ;
  - droits : autre chef de projet, chef de projet non embauché, agent, non connecté, autre agent, candidature déjà
    décidée.
- `src/lib/ai-interviews/ai.test.ts` (4 tests) : phrases inventées par Whisper, banque de questions, notes de secours,
  reconnaissance des formats par leurs octets.
- Les tests n'appellent jamais Groq (pas de clé dans `.env.test`) : ils passent par les solutions de secours.
- **Vérifié dans Chrome** avec une caméra et un micro simulés et de vrais appels à Groq : questions écrites par l'IA,
  enregistrement vidéo (`video/webm`, environ 2,9 Mo pour 2 minutes), transcription Whisper, analyse et lecteur vidéo
  chez le chef de projet.

**Pour tester à la main :** utiliser le build de production plutôt que `npm run dev`, qui a provoqué des délais dépassés
sur les appels à Groq (explication dans [IMPORTANT : configuration](IMPORTANT-configuration.md#entretien-vidéo-ia-et-démonstration--utiliser-le-build-de-production)).

```bash
cd "/Users/oumaymaayed/next project/thirdeye-pwa"
docker compose up -d mongo
npm run build && PORT=3002 COOKIE_SECURE=false npm start   # http://localhost:3002
npx vitest run --config ./vitest.config.e2e.mts test/ai-interviews.e2e.test.ts
```

1. Chef de projet embauché : créer et publier une offre d'emploi.
2. Agent : postuler à l'offre.
3. Chef de projet : ouvrir la candidature, « Prepare an AI video interview », relire et modifier les questions, puis
   « Send to the agent ».
4. Agent : My applications, « Take the interview », répondre aux 3 questions.
5. Chef de projet : recharger la page, ouvrir la candidature, lire l'analyse et regarder les vidéos.

## 11. Suite prévue

- **Entretien humain** avec le chef de projet après l'entretien vidéo : réutiliser l'entretien en ligne existant
  (Google Meet), avec des créneaux proposés par le chef de projet et choisis par l'agent.
- **Choix de la langue** (français, anglais, arabe) à l'invitation.
- **Réglage par offre** : entretien vidéo obligatoire, facultatif ou désactivé.
- **Suppression automatique** des vidéos après une durée fixée (par exemple 30 jours) et à la demande de l'agent.
