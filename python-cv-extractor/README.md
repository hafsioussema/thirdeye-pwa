# python-cv-extractor (ThirdEye, Module 3)

Micro-service FastAPI qui extrait le nom, le téléphone, la ville, la bio et les compétences
d'un CV PDF, pour pré-remplir le formulaire « Mon Profil Professionnel » de l'application Next.js.

Approche choisie : **extraction à base de règles (Regex + Keyword Matching)**, sans modèle
d'IA générative. C'est rapide, gratuit, 100 % local et déterministe : le même CV donne
toujours le même résultat.

---

## Sommaire

1. [Architecture et flux de données](#1-architecture-et-flux-de-données)
2. [Technologies et modèles utilisés](#2-technologies-et-modèles-utilisés)
3. [Le code Python expliqué](#3-le-code-python-expliqué)
4. [L'algorithme d'extraction, étape par étape](#4-lalgorithme-dextraction-étape-par-étape)
5. [La relation avec le projet Next.js](#5-la-relation-avec-le-projet-nextjs)
6. [Installation et lancement](#6-installation-et-lancement)
7. [Tester](#7-tester)
8. [Personnaliser](#8-personnaliser)
9. [Limites et pistes d'amélioration](#9-limites-et-pistes-damélioration)
10. [Exécution avec Docker Desktop](#10-exécution-avec-docker-desktop)

---

## 1. Architecture et flux de données

```
thirdeye/
├── frontend/                          # projet Next.js (port 3000)
│   ├── app/api/extract-cv/route.ts    # Route Handler : relais serveur vers Python
│   └── lib/cv-prefill.ts              # extractCv() + mapExtractionToForm()
└── python-cv-extractor/               # micro-service FastAPI (port 8000)
    ├── main.py
    ├── requirements.txt
    └── venv/
```

Parcours complet, de l'upload au formulaire :

```
 Navigateur (formulaire)          Serveur Next.js                 Micro-service Python
 ───────────────────────          ───────────────                 ────────────────────
 1. L'agent choisit son PDF
 2. extractCv(file)
    POST /api/extract-cv  ──────► 3. route.ts reçoit le fichier
                                     le retransmet en multipart
                                     POST :8000/extract-cv  ─────► 4. main.py : validation, lecture
                                                                      du PDF, extraction (voir §4)
                                  6. route.ts renvoie le JSON  ◄── 5. {fullName, phone, city, bio, skills}
 7. mapExtractionToForm(data)
    - phone  8 chiffres → +216…
    - skills → libellés de la grille
    - null   → champ vide
 8. Le formulaire est pré-rempli
 9. L'agent vérifie, complète,
    puis clique « Enregistrer mon profil »
```

Le navigateur ne parle **jamais** directement au service Python : tout passe par la route
Next.js. Avantages : pas de problème de CORS, l'adresse du service reste côté serveur, et on
peut la changer sans toucher au frontend.

---

## 2. Technologies et modèles utilisés

### 2.1 Y a-t-il un modèle d'IA dans ce projet ?

**Non, pas de modèle entraîné pour l'extraction elle-même.** Le cœur du service repose sur des
techniques classiques et explicables :

| Technique | Utilisée pour |
|-----------|---------------|
| Expressions régulières (Regex) | téléphone, champs `Nom :` / `Prénom :`, découpage en phrases |
| Keyword Matching par dictionnaire de synonymes | compétences, villes |
| Heuristiques (règles empiriques) | repérer un nom dans les premières lignes, repérer les titres de section |
| Normalisation de texte | comparer des mots sans tenir compte des accents, de la casse, des apostrophes |
| Cascade de stratégies avec repli | essayer la méthode la plus fiable, puis une moins fiable si elle échoue |

Il y a seulement deux « modèles » au sens large, qui ne sont pas du même type :

**a) Le modèle de données `CVExtraction` (Pydantic).** Ce n'est pas de l'IA : c'est la
description de la forme de la réponse JSON (champs, types, valeurs par défaut). FastAPI s'en
sert pour valider ce que le serveur renvoie et pour générer la documentation Swagger.

```python
class CVExtraction(BaseModel):
    fullName: Optional[str] = None   # une chaîne, ou null si non détecté
    phone: Optional[str] = None
    city: Optional[str] = None
    bio: Optional[str] = None
    skills: List[str] = []           # une liste de chaînes, vide si rien trouvé
```

**b) Le modèle spaCy `fr_core_news_sm` (optionnel).** C'est le seul modèle pré-entraîné du
projet : un petit modèle statistique de traitement du français (environ 15 Mo), appris sur
de grands corpus de textes. Dans ce projet, on n'utilise qu'une de ses fonctions, la
**reconnaissance d'entités nommées** (NER) : il repère dans un texte les mots qui désignent
une personne (`PER`), un lieu, une organisation. Il intervient **en dernier recours** pour le
nom, uniquement si les champs `Nom :` / `Prénom :` et l'heuristique des premières lignes n'ont
rien trouvé. S'il n'est pas installé, le service fonctionne quand même
(`/health` affiche alors `"spacy": false`).

### 2.2 Pourquoi pas un LLM ou un modèle de ML entraîné ?

| Critère | Règles (choix actuel) | LLM / modèle ML |
|---------|-----------------------|-----------------|
| Coût | nul | coût par appel (LLM) ou entraînement (ML) |
| Vitesse | quelques millisecondes | de 1 à plusieurs secondes (LLM) |
| Résultat | identique à chaque fois | peut varier |
| Référentiel fermé (25 compétences) | respecté par construction | à contraindre par prompt, avec risque de dérive |
| Données | le CV ne quitte jamais le serveur | envoi à une API externe |
| Mise en place | immédiate | données d'entraînement ou clé d'API |

Les règles ont un inconvénient : elles ne comprennent pas le sens. Un synonyme non prévu n'est
pas reconnu (voir §9).

### 2.3 Les bibliothèques

| Bibliothèque | Rôle dans `main.py` |
|--------------|---------------------|
| `fastapi` | framework web : déclare les routes `GET /health` et `POST /extract-cv`, valide les données, génère `/docs` |
| `uvicorn` | serveur qui fait tourner l'application FastAPI (`uvicorn main:app`) |
| `python-multipart` | permet à FastAPI de lire un fichier envoyé en `multipart/form-data` |
| `pdfplumber` | lit un PDF et en extrait le texte, page par page |
| `pydantic` | définit le modèle de données `CVExtraction` (installé avec FastAPI) |
| `re` (standard) | expressions régulières |
| `unicodedata` (standard) | décomposition des caractères accentués pour la normalisation |
| `io` (standard) | `BytesIO` : traite le PDF reçu en mémoire comme un fichier |
| `typing` (standard) | annotations `Optional`, `List` |
| `spacy` (optionnel) | NER en dernier recours pour le nom |

---

## 3. Le code Python expliqué

Tout le service tient dans un seul fichier, `main.py`, organisé de haut en bas comme suit.

### 3.1 Plan du fichier

| Bloc | Contenu | Rôle |
|------|---------|------|
| Imports | `io`, `re`, `unicodedata`, `pdfplumber`, FastAPI, Pydantic | outils utilisés plus bas |
| Chargement de spaCy | `try: ... except: NLP = None` | spaCy est optionnel ; une erreur de chargement n'arrête pas le serveur |
| Constantes | `MAX_FILE_SIZE`, `MIN_TEXT_LENGTH` | limites : 5 Mo, 30 caractères minimum |
| Application | `app = FastAPI(...)` + middleware CORS | crée l'API et autorise `localhost:3000` |
| Modèle de réponse | `class CVExtraction` | forme du JSON renvoyé |
| Utilitaires | `normalize`, `extract_text_from_pdf` | fonctions réutilisées par les extracteurs |
| Téléphone | `PHONE_LABEL`, `TN_PHONE`, `INTL_PHONE`, `_clean_phone`, `extract_phone` | un extracteur |
| Nom | `IGNORED_LINE_WORDS`, `_looks_like_name`, `_name_from_labels`, `extract_full_name` | un extracteur |
| Ville | `TN_CITIES`, `CITY_PATTERNS`, `_city_in`, `extract_city` | un extracteur |
| Bio | `BIO_HEADERS`, `OTHER_HEADERS`, `_is_header`, `extract_bio` | un extracteur |
| Compétences | `SKILLS_KEYWORDS`, `SKILL_PATTERNS`, `match_skills` | un extracteur |
| Routes | `health`, `extract_cv` | les deux URL exposées |

Chaque extracteur est une fonction **indépendante** qui prend le texte du CV et renvoie une
valeur ou `None`. Cette séparation permet de tester et d'améliorer un champ sans toucher aux
autres. Les noms qui commencent par `_` sont des fonctions internes, utilisées seulement par
l'extracteur voisin.

### 3.2 La route principale : `extract_cv`

```python
@app.post("/extract-cv", response_model=CVExtraction)
async def extract_cv(file: UploadFile = File(...)):
    ...
    return CVExtraction(
        fullName=extract_full_name(text),
        phone=extract_phone(text),
        city=extract_city(text),
        bio=extract_bio(text),
        skills=match_skills(text),
    )
```

- `@app.post("/extract-cv")` associe la fonction à l'URL `POST /extract-cv`.
- `file: UploadFile = File(...)` indique que le fichier arrive en `multipart/form-data`, dans
  un champ nommé `file`. Le `...` signifie « obligatoire ».
- `async` / `await file.read()` lit le fichier sans bloquer le serveur pendant l'envoi.
- `HTTPException(status_code=..., detail=...)` interrompt la fonction et renvoie l'erreur
  HTTP correspondante (400, 413 ou 422).
- `response_model=CVExtraction` force la réponse à respecter le modèle : si un champ a le
  mauvais type, FastAPI le détecte.
- Le dernier `return` appelle les 5 extracteurs sur le même texte et assemble le résultat.

### 3.3 La lecture du PDF

```python
def extract_text_from_pdf(content: bytes) -> str:
    pages = []
    with pdfplumber.open(io.BytesIO(content)) as pdf:
        for page in pdf.pages:
            pages.append(page.extract_text() or "")
    return "\n".join(pages).strip()
```

Le fichier reçu est en mémoire (`bytes`), pas sur le disque : `io.BytesIO` le fait passer pour
un fichier. `page.extract_text() or ""` évite une erreur sur une page sans texte. Les pages
sont recollées avec un saut de ligne pour garder une ligne de texte par ligne du PDF, ce dont
les extracteurs ont besoin.

### 3.4 La normalisation

```python
def normalize(text: str) -> str:
    text = text.replace("’", "'").replace("`", "'")
    text = unicodedata.normalize("NFKD", text)
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = text.lower().replace("-", " ").replace("_", " ")
    return re.sub(r"[ \t]+", " ", text)
```

L'astuce centrale est `unicodedata.normalize("NFKD", ...)` : elle **décompose** chaque lettre
accentuée en lettre de base + accent (`é` devient `e` + `´`). On supprime ensuite les
caractères « accents » (`unicodedata.combining`). Exemple :
`"Événementiel"` → `"evenementiel"`, `"Check-in"` → `"check in"`.

Grâce à cela, un seul mot-clé (`"evenementiel"`) reconnaît `Événementiel`, `EVENEMENTIEL` et
`événementiel`.

### 3.5 Les expressions régulières utilisées

Quelques éléments de syntaxe reviennent souvent :

| Syntaxe | Signification | Exemple |
|---------|---------------|---------|
| `(?<![a-z0-9])` | « pas de lettre ou chiffre juste avant » (lookbehind négatif) | `stock` ne se trouve pas dans `backstock` |
| `(?![a-z0-9])` | « pas de lettre ou chiffre juste après » (lookahead négatif) | `stock` ne se trouve pas dans `stockage` |
| `(?<!\d)` / `(?!\d)` | pareil, mais pour les chiffres | un numéro de 8 chiffres n'est pas pris dans un nombre plus long |
| `(?: ... \| ... )` | groupe « l'un ou l'autre » qui ne capture pas | `(?:\+\|00)` : `+` ou `00` |
| `( ... )` | groupe capturant, récupérable avec `m.group(n)` | les 3 blocs du numéro |
| `[^\d+\n]{0,15}` | de 0 à 15 caractères qui ne sont ni un chiffre, ni `+`, ni un saut de ligne | le `: ` après « Téléphone » |
| `re.I` | insensible à la casse | `Nom`, `NOM`, `nom` |
| `re.M` | `^` et `$` valent pour chaque ligne | un champ `Nom :` au milieu du texte |

Le téléphone étiqueté, décortiqué :

```python
PHONE_LABEL = re.compile(
    r"(?:t[ée]l[ée]?phone|t[ée]l|mobile|gsm|phone|whatsapp)\b"   # 1. l'étiquette
    r"[^\d+\n]{0,15}"                                            # 2. séparateur (":" et espaces)
    r"([+\d][\d\s.\-()]{6,20}\d)",                               # 3. le numéro
    re.I,
)
```

1. l'étiquette : `Téléphone`, `Telephone`, `Tel`, `Tél`, `Mobile`, `GSM`, `Phone`, `WhatsApp` ;
2. jusqu'à 15 caractères de séparation, sans chiffre ;
3. le numéro : il commence par `+` ou un chiffre, contient de 6 à 20 chiffres, espaces,
   points, tirets ou parenthèses, et finit par un chiffre. Sur `Téléphone: 77 508 93 44 / 76 321 44 55`,
   la capture s'arrête au `/` et donne `77 508 93 44`.

Le téléphone tunisien sans étiquette :

```python
TN_PHONE = re.compile(
    r"(?<!\d)(?:(?:\+|00)\s?216[\s.\-]?)?([2-9]\d)[\s.\-]?(\d{3})[\s.\-]?(\d{3})(?!\d)"
)
```

indicatif optionnel (`+216` ou `00216`), puis 2 chiffres (le premier entre 2 et 9), puis
3 chiffres, puis 3 chiffres, avec séparateurs facultatifs. Les trois groupes sont recollés
pour donner 8 chiffres.

### 3.6 Le keyword matching des compétences

```python
SKILL_PATTERNS = {
    skill: re.compile(
        r"(?<![a-z0-9])(?:" + "|".join(re.escape(normalize(k)) for k in kws) + r")(?![a-z0-9])"
    )
    for skill, kws in SKILLS_KEYWORDS.items()
}
```

C'est une **compréhension de dictionnaire** exécutée une seule fois au démarrage. Pour chaque
compétence, elle :

1. normalise chaque synonyme (`normalize(k)`) ;
2. protège les caractères spéciaux (`re.escape`) ;
3. les relie par `|` (« ou ») ;
4. entoure l'ensemble des deux garde-fous « mot entier ».

Pour « Gestion des stocks », l'expression compilée ressemble à :
`(?<![a-z0-9])(?:gestion des stocks|gestion de stock|stock|stocks)(?![a-z0-9])`.

Ensuite `match_skills` ne fait que tester les 25 expressions sur le texte normalisé :

```python
def match_skills(text: str) -> List[str]:
    norm = normalize(text)
    return [skill for skill, pattern in SKILL_PATTERNS.items() if pattern.search(norm)]
```

Compiler à l'avance évite de reconstruire les 25 expressions à chaque CV.

### 3.7 Les villes triées par longueur

```python
CITY_PATTERNS = sorted(
    ((display, re.compile(...alias...), len(alias)) for display, aliases in TN_CITIES for alias in aliases),
    key=lambda item: -item[2],
)
```

On teste les variantes **les plus longues d'abord**. Sans ce tri, `Hammam Sousse` serait
reconnu comme `Sousse`, parce que `sousse` apparaît dans le texte. Avec le tri, `hammam sousse`
est essayé en premier et gagne.

### 3.8 Le repli du nom vers spaCy

```python
if NLP is not None:
    doc = NLP(text[:600])
    for ent in doc.ents:
        if ent.label_ in ("PER", "PERSON") and len(ent.text.split()) >= 2:
            return ent.text.strip()
```

`NLP(...)` passe les 600 premiers caractères dans le modèle. `doc.ents` liste les entités
reconnues ; on garde la première personne composée d'au moins 2 mots (prénom + nom).

---

## 4. L'algorithme d'extraction, étape par étape

Principe général : **transformer le PDF en texte brut, puis appliquer une série de règles
simples et indépendantes, une par champ.** Chaque règle renvoie une valeur ou `null` ; une
règle qui échoue n'empêche jamais les autres de fonctionner.

### Étape 0 : validation du fichier

| Contrôle | Résultat si échec |
|----------|-------------------|
| Le fichier est un PDF (extension `.pdf` ou type `application/pdf`) | erreur 400 |
| Taille ≤ 5 Mo | erreur 413 |
| Le PDF s'ouvre correctement | erreur 400 |
| Le texte extrait fait au moins 30 caractères | erreur 422 (PDF scanné) |

Un PDF scanné est une image : il n'a pas de texte à lire. On ne fait pas d'OCR (trop lourd),
on renvoie donc une erreur claire et le frontend propose la saisie manuelle.

### Étape 1 : lecture du PDF

`pdfplumber` parcourt chaque page, en extrait le texte, puis on assemble le tout en un seul
texte (une ligne par ligne du PDF). Toutes les étapes suivantes travaillent sur ce texte.

### Étape 2 : la normalisation (`normalize`)

Pour comparer des mots sans se soucier de la façon dont ils sont écrits, on crée une version
« simplifiée » du texte : minuscules, **accents supprimés** (`Événementiel` → `evenementiel`),
apostrophes typographiques remplacées par des apostrophes droites, tirets et underscores
remplacés par des espaces (`Check-in` → `check in`).

Elle sert pour les compétences, la ville, les titres de section et les noms de champs.
Le texte d'origine est conservé quand on veut renvoyer la valeur telle qu'elle est écrite
(par exemple le nom).

### Étape 3 : le nom complet (`extract_full_name`), 3 niveaux

On essaie les méthodes de la plus fiable à la moins fiable, et on s'arrête à la première qui
réussit :

1. **Champs étiquetés.** Si le CV contient `Nom : DIOP` et `Prénom : Seydina Mouhamed` (ou une
   ligne `Nom et prénom : ...`), on assemble « Prénom Nom » en casse titre :
   *Seydina Mouhamed Diop*.
2. **Heuristique des 8 premières lignes.** On cherche une ligne qui ressemble à un nom :
   2 à 4 mots, chaque mot commençant par une majuscule, sans chiffre, sans `@`, sans `http`,
   et sans mot d'une liste d'exclusion (`CV`, `Curriculum`, `Etat civil`, `Formation`,
   `Compétences`...). C'est cette liste d'exclusion qui évite de prendre un titre de section
   pour un nom.
3. **spaCy (optionnel).** Si le modèle `fr_core_news_sm` est installé, on cherche une entité
   de type personne dans les 600 premiers caractères.

### Étape 4 : le téléphone (`extract_phone`), 3 niveaux

1. **Numéro précédé d'une étiquette** : `Téléphone`, `Tel`, `Mobile`, `GSM`, `Phone`,
   `WhatsApp`, suivi du numéro. Les espaces, points et tirets sont supprimés
   (`77 508 93 44` → `775089344`). Si le numéro commence par `+216`, `00216` ou `216` et
   contient 8 chiffres ensuite, on retire l'indicatif : `+216 98 123 456` → `98123456`.
2. **Format tunisien** (8 chiffres, avec ou sans indicatif), d'abord dans les 25 premières
   lignes, puis dans tout le texte.
3. **Format international** commençant par `+` (ex. `+33 6 12 34 56 78`).

Si le CV contient plusieurs numéros, on garde le premier.

### Étape 5 : la ville (`extract_city`)

On utilise une liste fermée de villes et gouvernorats tunisiens (`TN_CITIES`), avec leurs
variantes (`la marsa` / `marsa`, `le kef` / `kef`...). Les variantes les plus longues sont
testées en premier, pour que `Hammam Sousse` ne soit pas reconnu comme `Sousse`.

1. On cherche une ligne `Adresse`, `Ville`, `Domicile`, `Résidence`, `Localisation` (et la
   ligne suivante si ce n'est pas un autre champ) et on y cherche une ville de la liste.
2. Sinon, on regarde le haut du CV (12 premières lignes) en **ignorant** les lignes qui parlent
   de naissance et en **s'arrêtant au premier titre de section** (Expérience, Formation...) :
   les villes qui suivent sont des lieux de stage ou d'études, pas la résidence.

La comparaison se fait mot entier : `Tunisie` n'est pas pris pour `Tunis`.

### Étape 6 : la bio (`extract_bio`)

On cherche un titre de section de présentation (`Profil`, `Résumé`, `À propos`,
`Présentation`, `Objectif`, `Summary`...). On récupère les lignes qui suivent jusqu'à une
ligne vide ou jusqu'au titre de la section suivante (`Expérience`, `Formation`,
`Compétences`...), puis on garde les **3 premières phrases**, découpées avec
`re.split(r"(?<=[.!?])\s+", ...)` (on coupe après un `.`, `!` ou `?` suivi d'un espace).
Sans section de présentation, la bio vaut `null`.

### Étape 7 : les compétences (`match_skills`), le cœur du matching

Le référentiel est une **liste fermée de 25 compétences** (Terrain, Vente, Animation, Gestion,
Logistique, Langues). Chaque compétence a une liste de synonymes dans le dictionnaire
`SKILLS_KEYWORDS`. Par exemple :

```
"Animation commerciale" → ["animation commerciale", "animation", "animateur", "animatrice", ...]
"Gestion des stocks"    → ["gestion des stocks", "gestion de stock", "stock", "stocks"]
```

Au démarrage du serveur, chaque compétence est transformée en **une expression régulière
compilée** (voir §3.6). Les deux « garde-fous » obligent à trouver le **mot entier** :
`stockage` ne déclenche pas `stock`. Ensuite, pour chaque CV :

1. on normalise tout le texte (étape 2) ;
2. on teste les 25 expressions ;
3. on renvoie les noms **canoniques** des compétences trouvées, dans l'ordre du référentiel.

Comme seules les compétences du référentiel peuvent sortir, le résultat est directement
compatible avec les cases à cocher du formulaire, et plus tard avec le matching entre agents
et offres (voir §9).

### Étape 8 : assemblage de la réponse

```json
{
  "fullName": "Seydina Mouhamed Diop",
  "phone": "775089344",
  "city": null,
  "bio": null,
  "skills": ["Anglais", "Français"]
}
```

`null` (ou `[]` pour `skills`) signifie « non détecté ». Ce n'est pas une erreur : le champ
reste simplement vide dans le formulaire.

### Coût de calcul

Chaque extracteur parcourt le texte une ou quelques fois : le temps de traitement croît
linéairement avec la taille du CV. Pour un CV de 1 à 3 pages, le traitement (hors lecture du
PDF) se compte en millisecondes. Le plus lourd est la lecture du PDF par `pdfplumber`.

### Pourquoi cette approche ?

| Avantage | Détail |
|----------|--------|
| Rapide | quelques millisecondes par CV |
| Gratuit | aucune API externe, aucun quota |
| Prévisible | mêmes règles, mêmes résultats ; facile à déboguer |
| Facile à enrichir | ajouter un synonyme = ajouter un mot dans un dictionnaire |
| Aligné sur le formulaire | on ne renvoie que des valeurs que le formulaire sait afficher |

---

## 5. La relation avec le projet Next.js

Trois fichiers assurent la liaison. Chacun a un seul rôle.

### 5.1 `route.ts` : le relais serveur

Emplacement : `frontend/app/api/extract-cv/route.ts`.

- Reçoit le PDF envoyé par le navigateur (`multipart/form-data`, champ `file`).
- Le retransmet à `http://localhost:8000/extract-cv` (adresse modifiable avec la variable
  d'environnement `CV_EXTRACTOR_URL`).
- Renvoie la réponse JSON **avec le même code HTTP**, pour que le frontend puisse distinguer
  les erreurs.
- Si le service Python est éteint, renvoie une erreur 503.

### 5.2 `cv-prefill.ts` : l'adaptateur côté frontend

Emplacement : `frontend/lib/cv-prefill.ts`.

- `extractCv(file)` : envoie le PDF à `/api/extract-cv` et renvoie soit
  `{ ok: true, data }`, soit `{ ok: false, error }` avec un message affichable.
- `mapExtractionToForm(data)` : convertit la réponse du service en valeurs du formulaire.

Les conversions faites par `mapExtractionToForm` :

| Champ du service | Transformation | Champ du formulaire |
|------------------|----------------|---------------------|
| `fullName` | `null` → chaîne vide | Nom complet |
| `phone` | 8 chiffres → `+216` + numéro ; sinon gardé tel quel | Téléphone |
| `city` | `null` → chaîne vide | Ville de résidence |
| `bio` | `null` → chaîne vide | Bio / Présentation |
| `skills` | comparés aux libellés de la grille **sans tenir compte de la casse ni du type d'apostrophe** (`'` et `’`) | Cases cochées de la grille de compétences |

La comparaison des compétences ignore la casse et le type d'apostrophe (`'` ou `’`), pour que
`Encadrement d'équipe` soit reconnu quelle que soit la façon dont il est écrit.

### 5.3 Exemple d'utilisation

Dans un composant React, les deux fonctions s'utilisent ainsi :

```tsx
const [form, setForm] = useState<ProfileFormValues>({
  fullName: "", phone: "", city: "", bio: "", skills: [],
});

async function handleCvUpload(e: React.ChangeEvent<HTMLInputElement>) {
  const file = e.target.files?.[0];
  if (!file) return;

  const result = await extractCv(file);
  if (!result.ok) {
    setError(result.error);                    // proposer la saisie manuelle
    return;
  }
  setForm(mapExtractionToForm(result.data));   // pré-remplissage
}
```

Les champs pré-remplis restent modifiables : l'extraction propose, l'agent vérifie et complète
avant d'enregistrer.

### 5.4 Gestion des erreurs côté interface

| Code reçu | Signification | Comportement conseillé |
|-----------|---------------|------------------------|
| 200 | Extraction réussie | Pré-remplir ; les champs `null` restent vides |
| 400 | Fichier invalide ou corrompu | Message « fichier non valide », nouvel essai |
| 413 | PDF > 5 Mo | Message « fichier trop lourd » |
| 422 | PDF scanné (pas de texte) | Proposer la saisie manuelle |
| 503 | Service Python injoignable | Message « service indisponible », saisie manuelle |

### 5.5 Variables d'environnement et déploiement

| Variable | Où | Valeur en local |
|----------|----|-----------------|
| `CV_EXTRACTOR_URL` | `frontend/.env.local` | `http://localhost:8000` |

En production, le dossier `python-cv-extractor` se déploie tel quel sur un hébergeur Python
(Render, Railway, un VPS...). Il suffit alors de changer `CV_EXTRACTOR_URL` et, dans
`main.py`, la liste `allow_origins` du middleware CORS.

---

## 6. Installation et lancement

```bash
cd python-cv-extractor
python3 -m venv venv              # Python 3.12 ou 3.13 recommandé (pas 3.15)
source venv/bin/activate          # Windows : venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

`requirements.txt` minimal :

```
fastapi
uvicorn[standard]
python-multipart
pdfplumber
```

spaCy est optionnel. Pour l'activer : `pip install spacy` puis
`python -m spacy download fr_core_news_sm`. Sans lui, le nom est détecté par les champs
étiquetés puis par l'heuristique des premières lignes (niveaux 1 et 2 de l'étape 3 du §4).

Côté Next.js : copier `route.ts` dans `frontend/app/api/extract-cv/` et `cv-prefill.ts` dans
`frontend/lib/`, puis lancer `npm run dev` (port 3000) en même temps que `uvicorn` (port 8000).

---

## 7. Tester

- Santé : http://localhost:8000/health
- Swagger : http://localhost:8000/docs (`POST /extract-cv` > Try it out > choisir un PDF)
- En ligne de commande :

```bash
curl -X POST http://localhost:8000/extract-cv -F "file=@mon_cv.pdf"
```

Teste avec plusieurs CV de formats différents : la détection du nom et de la ville dépend
de la mise en page.

---

## 8. Personnaliser

| Je veux... | Je modifie... |
|------------|---------------|
| Ajouter un synonyme de compétence | `SKILLS_KEYWORDS` dans `main.py` (sans accents, en minuscules) |
| Ajouter une ville | `TN_CITIES` dans `main.py` |
| Ignorer un faux nom (titre de section) | `IGNORED_LINE_WORDS` dans `main.py` |
| Reconnaître un autre titre de bio | `BIO_HEADERS` dans `main.py` |
| Changer la taille maximale du PDF | `MAX_FILE_SIZE` dans `main.py` |

---

## 9. Limites et pistes d'amélioration

- **PDF scanné** : pas d'OCR pour l'instant (erreur 422, saisie manuelle).
- **Mots génériques** : `stock`, `budget`, `event` peuvent déclencher une compétence trop
  facilement. Si tu observes des faux positifs, retire-les de `SKILLS_KEYWORDS`.
- **Pas de compréhension du sens** : un synonyme absent du dictionnaire n'est pas reconnu
  (par exemple « vendeur en magasin » ne déclenche aucune compétence de la liste tant qu'on
  ne l'a pas ajouté).
- **Mise en page** : un CV en colonnes peut mélanger l'ordre des lignes dans le texte extrait,
  ce qui gêne la détection du nom et de la ville.
- **Numéros étrangers** : le service les renvoie tels quels, seul le format tunisien reçoit
  le préfixe `+216` côté frontend.

Pistes d'évolution : OCR pour les PDF scannés (Tesseract), extraction des années
d'expérience, ou un LLM en complément pour les CV atypiques, en gardant les règles comme
première passe.

### Lien avec la suite du Module 3 (matching)

Les compétences de l'agent et celles demandées par une offre viennent du **même référentiel
fermé**. Le matching peut donc se faire par simple intersection :
`score = compétences en commun / compétences demandées`. Si la rédaction automatisée des offres
(Vercel AI SDK) est contrainte de choisir ses compétences dans cette même liste, les deux
côtés sont directement comparables, sans traduction ni synonymes à gérer.

---

## 10. Exécution avec Docker Desktop

Le service peut tourner dans un conteneur, à côté de l'application et de MongoDB, dans le même
projet Docker Desktop. Il apparaît alors comme un troisième conteneur (`cv-extractor-1`).

### 10.1 Les fichiers

```
python-cv-extractor/
├── Dockerfile
├── .dockerignore
├── main.py
└── requirements.txt
```

| Fichier | Rôle |
|---------|------|
| `Dockerfile` | recette de l'image : Python 3.12 slim, installation des dépendances, copie de `main.py`, lancement d'uvicorn |
| `.dockerignore` | exclut `venv/`, `__pycache__/`, `.git`... pour une image légère et un build rapide |
| `docker-compose.snippet.yml` | les lignes à ajouter à ton `docker-compose.yml` existant |

Points clés du `Dockerfile` :

- `COPY requirements.txt` puis `pip install` **avant** de copier `main.py` : tant que les
  dépendances ne changent pas, Docker réutilise sa couche en cache, et un changement de code
  ne relance pas toute l'installation.
- `--host 0.0.0.0` : dans un conteneur, uvicorn doit écouter sur toutes les interfaces, sinon
  les autres conteneurs ne peuvent pas l'atteindre.
- Le service tourne avec un utilisateur non-root (`appuser`).
- `HEALTHCHECK` interroge `/health` : Docker Desktop affiche le conteneur « healthy » quand le
  service répond.

### 10.2 Test rapide du conteneur seul

Docker Desktop doit être ouvert. Depuis le dossier qui **contient** `python-cv-extractor` :

```bash
docker build -t thirdeye-cv-extractor ./python-cv-extractor
docker run --rm -p 8000:8000 thirdeye-cv-extractor
```

Si le port 8000 est déjà utilisé, arrête d'abord le `uvicorn` lancé à la main dans ton terminal
(`Ctrl + C`). Ouvre ensuite http://localhost:8000/docs.

### 10.3 Ajout au `docker-compose.yml` du projet

Ajoute le service `cv-extractor` et, dans le service `app`, la variable `CV_EXTRACTOR_URL` :

```yaml
services:
  cv-extractor:
    build:
      context: ./python-cv-extractor
    restart: unless-stopped
    ports:
      - "8000:8000"        # optionnel : pour tester /docs depuis ton Mac
    healthcheck:
      test: ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')"]
      interval: 30s
      timeout: 5s
      start_period: 10s
      retries: 3

  app:
    # ... ta configuration existante ...
    environment:
      CV_EXTRACTOR_URL: http://cv-extractor:8000
    depends_on:
      cv-extractor:
        condition: service_healthy
```

Adapte `context:` au chemin réel du dossier `python-cv-extractor` par rapport à ton
`docker-compose.yml`. Puis lance :

```bash
docker compose up -d --build
```

Dans Docker Desktop, le projet affiche alors `app-1`, `mongo-1` et `cv-extractor-1`.

### 10.4 Pourquoi `http://cv-extractor:8000` et pas `localhost`

Chaque conteneur a son propre `localhost`. Dans le conteneur `app`, `localhost:8000` désigne
`app` lui-même, pas le service Python. Docker Compose crée un réseau commun où chaque service
est joignable par son **nom** : `cv-extractor`.

| Où tourne Next.js | Valeur de `CV_EXTRACTOR_URL` |
|-------------------|------------------------------|
| Dans le conteneur `app` | `http://cv-extractor:8000` |
| Sur ton Mac (`npm run dev`), Python dans Docker | `http://localhost:8000` (grâce à `ports: "8000:8000"`) |

Comme l'appel part du serveur Next.js (la route `route.ts`) et non du navigateur, la
configuration CORS n'est pas concernée.

### 10.5 Commandes utiles

```bash
docker compose logs -f cv-extractor          # voir les logs en direct
docker compose up -d --build cv-extractor    # reconstruire après un changement de main.py
docker compose restart cv-extractor          # redémarrer
docker compose stop cv-extractor             # arrêter ce service seulement
docker compose ps                            # états, dont "healthy"
```

Après chaque modification de `main.py`, il faut **reconstruire** l'image (`--build`), car le
code est copié dans l'image au moment du build.

### 10.6 Option : rechargement automatique pendant le développement

Pour éviter de reconstruire à chaque modification, monte le code dans le conteneur et lance
uvicorn avec `--reload` (à utiliser en développement uniquement) :

```yaml
  cv-extractor:
    build:
      context: ./python-cv-extractor
    volumes:
      - ./python-cv-extractor/main.py:/app/main.py
    command: ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]
    ports:
      - "8000:8000"
```

### 10.7 Problèmes fréquents

| Symptôme | Cause probable | Solution |
|----------|----------------|----------|
| `port is already allocated` | un `uvicorn` local occupe déjà le port 8000 | l'arrêter, ou changer en `"8001:8000"` |
| Next.js renvoie 503 « Service d'extraction indisponible » | `CV_EXTRACTOR_URL` pointe vers `localhost` dans le conteneur `app` | utiliser `http://cv-extractor:8000` |
| Le conteneur reste « unhealthy » | le service plante au démarrage | `docker compose logs cv-extractor` |
| Le build échoue sur `pip install` | version de Python ou de paquet incompatible | garder `python:3.12-slim` et le `requirements.txt` minimal |
| Ma modification de `main.py` n'a aucun effet | l'image n'a pas été reconstruite | `docker compose up -d --build cv-extractor` |
