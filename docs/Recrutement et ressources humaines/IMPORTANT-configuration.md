# IMPORTANT : configuration, clés et lancement

À lire avant de lancer l'application, de tester le module RH ou de faire une démonstration. Ce fichier ne contient
**aucune valeur secrète** : les clés restent dans `.env` et `.env.local`, ignorés par Git.

## 1. Les deux fichiers de configuration

| Fichier | Lu par | Contenu |
|---|---|---|
| `.env` | **Docker** (`docker compose`, port 3000) et Next.js | Configuration de base (base de données, secrets) |
| `.env.local` | `npm run dev` (port 3001) et `npm start` (port 3002) | Les mêmes réglages, plus les clés personnelles |

Le conteneur Docker ne lit **que** `.env` (`env_file: .env` dans `docker-compose.yml`). Une clé présente seulement dans
`.env.local` n'existe pas dans Docker.

### Clés à mettre dans les deux fichiers

| Clé | Sert à | Sans elle |
|---|---|---|
| `GROQ_API_KEY` | IA : bio du CV, questions, transcription et analyse de l'entretien vidéo | Solutions de secours (bio et questions par règles, notes sur la longueur des réponses) |
| `GOOGLE_CLIENT_ID` | Liens Google Meet des entretiens RH / chef de projet | Liens Jitsi Meet |
| `GOOGLE_CLIENT_SECRET` | idem | idem |
| `GOOGLE_REFRESH_TOKEN` | idem | idem |

État vérifié le 4 novembre 2026 : les quatre clés sont dans `.env` et dans `.env.local`, et le conteneur Docker
se connecte bien à Google.

## 2. Google Meet : l'accès expire tous les 7 jours

L'écran de consentement Google est en mode **Test** (le projet Google Cloud « essaie »). Dans ce mode, le
`GOOGLE_REFRESH_TOKEN` **expire après 7 jours**. Les entretiens RH / chef de projet passent alors sur Jitsi, avec le
message « Google Meet unavailable » dans les logs du serveur.

**À faire la veille d'une démonstration :**

1. Générer un nouveau jeton :
   ```bash
   cd "/Users/oumaymaayed/next project/thirdeye-pwa"
   npm run google:auth
   ```
   Se connecter avec le compte Google des entretiens (utilisateur test du projet), accepter l'accès à l'agenda.
2. Copier la ligne `GOOGLE_REFRESH_TOKEN=…` affichée dans le terminal dans **`.env.local` et dans `.env`**
   (remplacer l'ancienne ligne).
3. Relancer ce qui tourne :
   - Docker : `docker compose up -d --force-recreate app`
   - `npm run dev` ou `npm start` : arrêter (`Ctrl + C`) puis relancer.

La configuration complète de Google Cloud est décrite dans
[le journal de session, partie 6](README-session-2026-10-25.md#6-entretien-en-ligne-rh-et-chef-de-projet).

## 3. Les ports et les façons de lancer l'application

| Port | Commande | Mode | Hors ligne | Usage |
|---|---|---|---|---|
| **3000** | `docker compose up -d` | Production (image Docker) | ✅ | Démonstration « comme en vrai » |
| **3001** | `npm run dev` | Développement | ❌ | Coder et tester les fonctionnalités, rechargement automatique |
| **3002** | `npm run build && PORT=3002 COOKIE_SECURE=false npm start` | Production (sans Docker) | ✅ | Tester le mode hors ligne et l'installation PWA |

Ne lancer qu'un serveur Next.js local à la fois (3001 **ou** 3002) : ils partagent le dossier `.next`. Docker
(port 3000) peut tourner en même temps.

Toujours commencer par entrer dans le dossier du projet :

```bash
cd "/Users/oumaymaayed/next project/thirdeye-pwa"
```

### Port 3002 (production locale, avec le mode hors ligne)

```bash
npm run build && PORT=3002 COOKIE_SECURE=false npm start
```

- `npm run build` : à refaire après chaque modification du code (sinon `PORT=3002 COOKIE_SECURE=false npm start` suffit).
- `COOKIE_SECURE=false` : nécessaire en `http://localhost` (les cookies sécurisés exigent HTTPS).
- `npm start` copie `public/` et `.next/static` à côté du serveur et charge `.env.local`.
- Erreur `EADDRINUSE` : un serveur tourne déjà sur ce port. L'utiliser, ou l'arrêter avec `Ctrl + C` dans son terminal.

### Port 3000 (Docker)

```bash
docker compose up -d --build              # après une modification du code (reconstruit l'image)
docker compose up -d --force-recreate app # après une modification de .env (relit les clés)
docker compose up -d mongo                # seulement la base de données (pour npm run dev, npm start, les tests)
```

Pour servir Docker sur un autre port, par exemple 3002 : `PORT=3002 docker compose up -d` (ne pas lancer `npm start`
sur le même port en même temps).

### Port 3001 (développement)

```bash
npm run dev
```

Pas de mode hors ligne ni de service worker en développement (désactivés volontairement).

### Entretien vidéo IA et démonstration : utiliser le build de production

Pour tester l'entretien vidéo avec l'IA et pour la démonstration, utiliser **le build de production** (port 3002 ou
Docker sur le port 3000), **pas `npm run dev`** :

```bash
cd "/Users/oumaymaayed/next project/thirdeye-pwa" && npm run build && PORT=3002 COOKIE_SECURE=false npm start
```

**Pourquoi :** le 7 novembre 2026, le même test (relancer l'analyse d'un entretien de 3 réponses avec de vrais appels à
Groq) a donné deux résultats très différents.

| | `npm run dev` | Build de production |
|---|---|---|
| Durée | 90 secondes | 21 secondes |
| Transcription Whisper | Réussie | Réussie, après un nouvel essai |
| Analyse par l'IA | Délai dépassé : notes de secours, sans IA | Réussie (note 65/100) |
| Connexion à MongoDB | Coupée (`server monitor timeout`) | Pas d'erreur |

Au même moment, hors du serveur Next, Groq répondait en moins d'une seconde et MongoDB en quelques millisecondes.
L'explication la plus probable, **non prouvée**, est que le serveur de développement se bloque par moments, ce qui fait
expirer ses appels réseau. C'est aussi en mode `npm run dev` que le vrai entretien de test avait perdu ses 3
transcriptions (« No answer heard »).

En production aussi, le premier appel à Whisper peut échouer (`fetch failed`, cause non identifiée) : les nouvelles
tentatives automatiques et le bouton **« Re-run the analysis »** sont là pour ça. En cas d'analyse sans note ou notée
« Scores without AI », cliquer sur ce bouton sans refaire passer l'entretien.

`npm run dev` reste adapté pour coder et tester les écrans. Après une modification du code, refaire `npm run build`
avant de tester en production.

## 4. Prérequis

- **Docker Desktop** lancé : MongoDB tourne dans Docker, même pour `npm run dev`, `npm start` et les tests.
- **Caméra, micro et mode hors ligne** : uniquement en contexte sécurisé, `localhost` ou HTTPS. Sur un téléphone,
  `http://192.168…` ne suffit pas : passer par un câble USB (`localhost`) ou une adresse HTTPS.
- **Next.js 16.4.0** affiche une alerte de sécurité et peut arrêter `npm run dev` au premier lancement : relancer la
  commande. La mise à jour vers 16.4.3 reste à faire.

## 5. Tests

```bash
npm run typecheck
npm test                 # tests unitaires
npm run test:e2e         # tests e2e (MongoDB doit tourner : docker compose up -d mongo)
```

Les tests e2e utilisent `.env.test` (base `thirdeye_test`, sans clé Groq ni Google) : ils n'appellent jamais d'IA ni
Google et passent par les solutions de secours. Les échecs du module campagnes (`agreement.test.ts`,
`receipts.e2e.test.ts`) viennent d'un fichier blockchain généré absent et existent sur `main`.

## 6. Comptes pour tester

| Rôle | Comment l'obtenir |
|---|---|
| Agent terrain, chef de projet | `/inscription` |
| RH | Créé par l'admin dans **Utilisateurs** (mot de passe temporaire à changer) |
| Admin | `admin@thirdeye.local` (déjà en base) |

Un chef de projet doit être **embauché par les RH** avant d'accéder à son espace et de publier des offres d'emploi.
