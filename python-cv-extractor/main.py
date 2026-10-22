"""
ThirdEye - Module 3 (Recrutement et matching)
Micro-service d'extraction de CV PDF.

Lancer :  uvicorn main:app --reload --port 8000
Docs   :  http://localhost:8000/docs
"""

import io
import re
import unicodedata
from typing import List, Optional

import pdfplumber
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# spaCy est optionnel : si le modèle n'est pas installé, on utilise seulement l'heuristique.
try:
    import spacy

    NLP = spacy.load("fr_core_news_sm")
except Exception:  # modèle absent ou spaCy non installé
    NLP = None

MAX_FILE_SIZE = 5 * 1024 * 1024  # 5 Mo
MIN_TEXT_LENGTH = 30  # en dessous, on considère le PDF comme scanné (image)

app = FastAPI(title="ThirdEye - CV Extractor", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Modèle de réponse
# ---------------------------------------------------------------------------
class CVExtraction(BaseModel):
    fullName: Optional[str] = None
    phone: Optional[str] = None
    city: Optional[str] = None
    bio: Optional[str] = None
    skills: List[str] = []
    rawText: Optional[str] = None


# ---------------------------------------------------------------------------
# Utilitaires de texte
# ---------------------------------------------------------------------------
def normalize(text: str) -> str:
    """minuscules, sans accents, apostrophes unifiées, tirets -> espaces."""
    text = text.replace("’", "'").replace("`", "'")
    text = unicodedata.normalize("NFKD", text)
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = text.lower().replace("-", " ").replace("_", " ")
    return re.sub(r"[ \t]+", " ", text)


def extract_text_from_pdf(content: bytes) -> str:
    pages = []
    with pdfplumber.open(io.BytesIO(content)) as pdf:
        for page in pdf.pages:
            pages.append(page.extract_text() or "")
    return "\n".join(pages).strip()


# ---------------------------------------------------------------------------
# 1) Téléphone (Regex)
# ---------------------------------------------------------------------------
# Tunisie : [+216 | 00216] + 8 chiffres (le 1er chiffre est 2,3,4,5,7 ou 9 en pratique)
TN_PHONE = re.compile(
    r"(?<!\d)(?:(?:\+|00)\s?216[\s.\-]?)?([2-9]\d)[\s.\-]?(\d{3})[\s.\-]?(\d{3})(?!\d)"
)
# International générique : +33 6 12 34 56 78, +1 202 555 0123, ...
INTL_PHONE = re.compile(r"\+\d{1,3}[\s.\-]?(?:\(?\d{1,4}\)?[\s.\-]?){2,5}\d")


# Numéro précédé d'une étiquette : "Téléphone: 77 508 93 44 / 76 ...", "Tel : +216 98 123 456"
PHONE_LABEL = re.compile(
    r"(?:t[ée]l[ée]?phone|t[ée]l|mobile|gsm|phone|whatsapp)\b[^\d+\n]{0,15}([+\d][\d\s.\-()]{6,20}\d)",
    re.I,
)


def _clean_phone(raw: str) -> str:
    digits = re.sub(r"[^\d+]", "", raw)
    # indicatif tunisien -> on garde les 8 chiffres locaux
    if digits.startswith("+216") and len(digits) == 12:
        return digits[4:]
    if digits.startswith("00216") and len(digits) == 13:
        return digits[5:]
    if digits.startswith("216") and len(digits) == 11:
        return digits[3:]
    return digits


def extract_phone(text: str) -> Optional[str]:
    # 1) numéro précédé d'une étiquette (Téléphone, Tel, Mobile...) : le plus fiable
    m = PHONE_LABEL.search(text)
    if m:
        return _clean_phone(m.group(1))

    # 2) sinon, format tunisien / international, d'abord dans le haut du CV
    head = "\n".join(text.splitlines()[:25])
    for zone in (head, text):
        m = TN_PHONE.search(zone)
        if m:
            return f"{m.group(1)}{m.group(2)}{m.group(3)}"  # 8 chiffres sans séparateur
        m = INTL_PHONE.search(zone)
        if m:
            return _clean_phone(m.group(0))
    return None


# ---------------------------------------------------------------------------
# 2) Nom complet (heuristique + spaCy)
# ---------------------------------------------------------------------------
IGNORED_LINE_WORDS = {
    "cv", "curriculum", "vitae", "resume", "profil", "profile", "contact",
    "email", "e mail", "tel", "telephone", "adresse", "linkedin", "github",
    "competences", "experience", "experiences", "formation", "langues", "objectif",
    "etat", "civil", "etudes", "professionnelles", "professionnelle", "connaissances",
    "informatiques", "loisirs", "coordonnees", "informations", "personnelles",
    "parcours", "diplomes", "certifications", "projets", "references", "centres",
    "interet", "skills", "education", "languages", "summary", "about",
}
NAME_WORD = re.compile(r"^[A-Za-zÀ-ÿ'’\-]{2,}$")


def _looks_like_name(line: str) -> bool:
    if any(ch.isdigit() for ch in line) or "@" in line or "http" in line.lower():
        return False
    words = line.split()
    if not 2 <= len(words) <= 4:
        return False
    if any(normalize(w).strip(".:") in IGNORED_LINE_WORDS for w in words):
        return False
    if not all(NAME_WORD.match(w) for w in words):
        return False
    # chaque mot commence par une majuscule (ou ligne entièrement en majuscules)
    return all(w[0].isupper() for w in words)


# Champs étiquetés : "Nom: DIOP" + "Prénom: Seydina Mouhamed", ou "Nom et prénom : ..."
LAST_NAME_LABEL = re.compile(r"^\s*nom(?:\s+de\s+famille)?\s*[:\-]\s*(.+)$", re.I | re.M)
FIRST_NAME_LABEL = re.compile(r"^\s*pr[ée]noms?\s*[:\-]\s*(.+)$", re.I | re.M)
FULL_NAME_LABEL = re.compile(r"^\s*nom\s*(?:et|&)\s*pr[ée]noms?\s*[:\-]\s*(.+)$", re.I | re.M)


def _name_from_labels(text: str) -> Optional[str]:
    m = FULL_NAME_LABEL.search(text)
    if m and len(m.group(1).strip()) <= 60:
        return m.group(1).strip().title()

    last, first = LAST_NAME_LABEL.search(text), FIRST_NAME_LABEL.search(text)
    if last and first:
        full = f"{first.group(1).strip()} {last.group(1).strip()}"
        if len(full) <= 60:
            return full.title()
    return None


def extract_full_name(text: str) -> Optional[str]:
    labelled = _name_from_labels(text)
    if labelled:
        return labelled

    lines = [l.strip() for l in text.splitlines() if l.strip()]
    for line in lines[:8]:
        if _looks_like_name(line):
            return line.title() if line.isupper() else line

    if NLP is not None:
        doc = NLP(text[:600])
        for ent in doc.ents:
            if ent.label_ in ("PER", "PERSON") and len(ent.text.split()) >= 2:
                return ent.text.strip()
    return None


# ---------------------------------------------------------------------------
# 2 bis) Ville de résidence (liste de villes et gouvernorats tunisiens)
# ---------------------------------------------------------------------------
# (nom affiché, alias sans accents en minuscules)
TN_CITIES = [
    # Gouvernorats
    ("Tunis", ["tunis"]), ("Ariana", ["ariana", "l'ariana"]), ("Ben Arous", ["ben arous"]),
    ("Manouba", ["manouba", "la manouba"]), ("Nabeul", ["nabeul"]), ("Zaghouan", ["zaghouan"]),
    ("Bizerte", ["bizerte"]), ("Béja", ["beja"]), ("Jendouba", ["jendouba"]),
    ("Le Kef", ["le kef", "kef"]), ("Siliana", ["siliana"]), ("Sousse", ["sousse"]),
    ("Monastir", ["monastir"]), ("Mahdia", ["mahdia"]), ("Sfax", ["sfax"]),
    ("Kairouan", ["kairouan"]), ("Kasserine", ["kasserine"]), ("Sidi Bouzid", ["sidi bouzid"]),
    ("Gabès", ["gabes"]), ("Médenine", ["medenine"]), ("Tataouine", ["tataouine"]),
    ("Gafsa", ["gafsa"]), ("Tozeur", ["tozeur"]), ("Kébili", ["kebili"]),
    # Villes courantes
    ("La Marsa", ["la marsa", "marsa"]), ("Carthage", ["carthage"]),
    ("La Goulette", ["la goulette", "goulette"]), ("Le Bardo", ["le bardo", "bardo"]),
    ("Radès", ["rades"]), ("Hammam Lif", ["hammam lif"]), ("Hammamet", ["hammamet"]),
    ("Kélibia", ["kelibia"]), ("Korba", ["korba"]), ("Djerba", ["djerba"]),
    ("Zarzis", ["zarzis"]), ("Ezzahra", ["ezzahra"]), ("Mégrine", ["megrine"]),
    ("El Mourouj", ["el mourouj", "mourouj"]), ("Ennasr", ["ennasr", "el nasr"]),
    ("La Soukra", ["la soukra", "soukra"]), ("Raoued", ["raoued"]), ("Mornag", ["mornag"]),
    ("Borj Cédria", ["borj cedria"]), ("Hammam Sousse", ["hammam sousse"]),
    ("Msaken", ["msaken"]), ("Mateur", ["mateur"]), ("Grombalia", ["grombalia"]),
    ("Menzel Bourguiba", ["menzel bourguiba"]), ("Dar Chaabane", ["dar chaabane"]),
    ("Beni Khiar", ["beni khiar"]), ("Menzel Temime", ["menzel temime"]),
]

# Alias les plus longs d'abord ("hammam sousse" avant "sousse")
CITY_PATTERNS = sorted(
    (
        (display, re.compile(r"(?<![a-z0-9])" + re.escape(alias) + r"(?![a-z0-9])"), len(alias))
        for display, aliases in TN_CITIES
        for alias in aliases
    ),
    key=lambda item: -item[2],
)

ADDRESS_LABEL = re.compile(
    r"\b(?:adresse|address|ville|domicile|residence|habite|localisation)\b", re.I
)
BIRTH_WORDS = ("naissance", "ne le", "nee le", "born")


FOREIGN_INDICATORS = re.compile(
    r"\b(?:dakar|senegal|abidjan|paris|france|casablanca|maroc|alger|algerie|bamako|mali|conakry|guinee|lome|togo|cotonou|benin|ouagadougou|yaounde|cameroun|douala|kinshasa|congo|canada|montreal|quebec|belgique|bruxelles)\b",
    re.I,
)


def _city_in(zone: str) -> Optional[str]:
    norm = normalize(zone)
    if FOREIGN_INDICATORS.search(norm):
        return None
    for display, pattern, _ in CITY_PATTERNS:
        if pattern.search(norm):
            return display
    return None


def extract_city(text: str) -> Optional[str]:
    lines = [l.strip() for l in text.splitlines() if l.strip()]

    # 1) ligne étiquetée "Adresse : ..." (et la ligne suivante si elle n'est pas un autre champ)
    for i, line in enumerate(lines):
        if ADDRESS_LABEL.search(normalize(line)):
            zone = line
            if i + 1 < len(lines) and ":" not in lines[i + 1]:
                zone += " " + lines[i + 1]
            city = _city_in(zone)
            if city:
                return city

    # 2) sinon, haut du CV, en ignorant les lieux de naissance
    head = []
    for l in lines[:12]:
        # on s'arrête au premier titre de section (Expérience, Formation...) : les villes
        # qui suivent sont des lieux de stage ou d'études, pas la résidence
        if len(l) <= 40 and _is_header(l, OTHER_HEADERS):
            break
        if not any(w in normalize(l) for w in BIRTH_WORDS):
            head.append(l)
    return _city_in(" ".join(head))


# ---------------------------------------------------------------------------
# 3) Bio / présentation
# ---------------------------------------------------------------------------
BIO_HEADERS = (
    "profil", "profile", "resume", "a propos", "apropos", "about",
    "presentation", "objectif", "summary", "a propos de moi",
)
OTHER_HEADERS = (
    "experience", "formation", "education", "competences", "skills",
    "langues", "languages", "projets", "certifications", "loisirs",
    "centres d'interet", "contact", "diplomes",
)


def _is_header(line: str, headers) -> bool:
    n = normalize(line).strip(" :.-")
    return any(n == h or (n.startswith(h) and len(n) <= len(h) + 20) for h in headers)


def extract_bio(text: str) -> Optional[str]:
    lines = [l.strip() for l in text.splitlines()]
    for i, line in enumerate(lines):
        if line and _is_header(line, BIO_HEADERS) and len(line) <= 40:
            block = []
            for nxt in lines[i + 1:]:
                if not nxt:
                    if block:
                        break
                    continue
                if _is_header(nxt, OTHER_HEADERS) and len(nxt) <= 40:
                    break
                block.append(nxt)
            paragraph = " ".join(block).strip()
            if paragraph:
                sentences = re.split(r"(?<=[.!?])\s+", paragraph)
                return " ".join(sentences[:3]).strip()
    return None


# ---------------------------------------------------------------------------
# 4) Compétences : Keyword Matching sur une liste fermée
# ---------------------------------------------------------------------------
SKILLS_KEYWORDS = {
    # Terrain
    "Check-in terrain": ["check in terrain", "check in", "checkin", "pointage terrain"],
    "Inventaire": ["inventaire", "inventaires", "inventory"],
    "Merchandising": ["merchandising", "merchandiser"],
    "Mise en rayon": ["mise en rayon", "mise en rayons", "remplissage rayon", "rayonnage", "facing"],
    # Vente
    "Négociation": ["negociation", "negociations", "negocier", "negotiation"],
    "Prospection": ["prospection", "prospecter", "prospecting"],
    "Relation client": ["relation client", "relations clients", "service client", "customer service"],
    "Vente conseil": ["vente conseil", "conseiller de vente", "conseillere de vente",
                      "conseiller commercial", "vendeur conseil", "conseil client"],
    # Animation
    "Animation commerciale": ["animation commerciale", "animation", "animateur", "animatrice",
                              "animation point de vente"],
    "Démonstration produit": ["demonstration produit", "demonstration de produit", "demonstrateur",
                              "demonstratrice", "demo produit", "product demo"],
    "Prise de parole": ["prise de parole", "parler en public", "public speaking", "communication orale"],
    "Événementiel": ["evenementiel", "evenement", "evenements", "event", "events"],
    # Gestion
    "Encadrement d'équipe": ["encadrement d'equipe", "encadrement", "management d'equipe",
                             "team management", "chef d'equipe", "team leader"],
    "Planification": ["planification", "planifier", "planning"],
    "Reporting": ["reporting", "rapports d'activite", "compte rendu"],
    "Suivi budgétaire": ["suivi budgetaire", "gestion budgetaire", "budget", "budgets"],
    # Logistique
    "Gestion des livraisons": ["gestion des livraisons", "livraison", "livraisons", "delivery"],
    "Gestion des stocks": ["gestion des stocks", "gestion de stock", "stock", "stocks"],
    "Planification logistique": ["planification logistique", "logistique", "supply chain"],
    "Préparation de commande": ["preparation de commande", "preparation de commandes",
                                "preparateur de commande", "picking"],
    # Langues
    "Anglais": ["anglais", "english"],
    "Arabe": ["arabe", "arabic"],
    "Espagnol": ["espagnol", "spanish"],
    "Français": ["francais", "french"],
    "Italien": ["italien", "italian"],
}

# On compile une seule fois : mot entier uniquement (évite "stockage" -> "stock" par accident)
SKILL_PATTERNS = {
    skill: re.compile(
        r"(?<![a-z0-9])(?:" + "|".join(re.escape(normalize(k)) for k in kws) + r")(?![a-z0-9])"
    )
    for skill, kws in SKILLS_KEYWORDS.items()
}


def match_skills(text: str) -> List[str]:
    norm = normalize(text)
    return [skill for skill, pattern in SKILL_PATTERNS.items() if pattern.search(norm)]


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@app.get("/health")
def health():
    return {"status": "ok", "spacy": NLP is not None}


@app.post("/extract-cv", response_model=CVExtraction)
async def extract_cv(file: UploadFile = File(...)):
    if not (file.filename or "").lower().endswith(".pdf") and file.content_type != "application/pdf":
        raise HTTPException(status_code=400, detail="Le fichier doit être un PDF.")

    content = await file.read()
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="PDF trop volumineux (5 Mo maximum).")

    try:
        text = extract_text_from_pdf(content)
    except Exception:
        raise HTTPException(status_code=400, detail="Impossible de lire ce PDF (fichier corrompu ?).")

    if len(text) < MIN_TEXT_LENGTH:
        raise HTTPException(
            status_code=422,
            detail="Aucun texte détecté : le PDF semble scanné (image). Saisissez les informations manuellement.",
        )

    return CVExtraction(
        fullName=extract_full_name(text),
        phone=extract_phone(text),
        city=extract_city(text),
        bio=extract_bio(text),
        skills=match_skills(text),
        rawText=text,
    )