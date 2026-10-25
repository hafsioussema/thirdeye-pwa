/**
 * CV text -> name, phone, city, bio and skills, by rules (regex + keyword lists), no AI: fast, free, deterministic.
 * Ported one to one from the former python-cv-extractor (main.py); each extractor reads the same text and returns a
 * value or null, so one failing never stops the others. Pure functions: no I/O, unit tested in extract.test.ts.
 */

export type CvExtraction = {
  fullName: string | null;
  phone: string | null;
  city: string | null;
  bio: string | null;
  skills: string[];
};

export function extractCv(text: string): CvExtraction {
  return {
    fullName: extractFullName(text),
    phone: extractPhone(text),
    city: extractCity(text),
    bio: extractBio(text),
    skills: matchSkills(text),
  };
}

// ---------------------------------------------------------------------------
// Text helpers (Python string behaviour the rules rely on)
// ---------------------------------------------------------------------------

/** Lower case, no accents, one kind of apostrophe, dashes and underscores as spaces. */
export function normalize(text: string): string {
  return text
    .replace(/[’`]/g, "'")
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[-_]/g, ' ')
    .replace(/[ \t]+/g, ' ');
}

/** Python's str.splitlines(). */
const splitLines = (text: string) => text.split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/);

/** Python's str.strip(chars). */
const stripChars = (s: string, chars: string) => {
  let a = 0;
  let b = s.length;
  while (a < b && chars.includes(s[a])) a++;
  while (b > a && chars.includes(s[b - 1])) b--;
  return s.slice(a, b);
};

const isLetter = (c: string) => /\p{L}/u.test(c);
const isUpperChar = (c: string) => c !== c.toLowerCase() && c === c.toUpperCase();

/** Python's str.isupper(): at least one cased letter and no lower-case one. */
const isUpper = (s: string) => /\p{Lu}/u.test(s) && !/\p{Ll}/u.test(s);

/** Python's str.title(): a capital at the start of every run of letters ("jean-pierre o'neil" -> "Jean-Pierre O'Neil"). */
function title(s: string): string {
  let out = '';
  let prevLetter = false;
  for (const c of s) {
    out += prevLetter ? c.toLowerCase() : c.toUpperCase();
    prevLetter = isLetter(c);
  }
  return out;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------------------------------------------------------------------------
// 1) Phone (regex)
// ---------------------------------------------------------------------------

/** Tunisia: [+216 | 00216] + 8 digits. */
const TN_PHONE = /(?<!\d)(?:(?:\+|00)\s?216[\s.-]?)?([2-9]\d)[\s.-]?(\d{3})[\s.-]?(\d{3})(?!\d)/;
/** Any international number: +33 6 12 34 56 78, +1 202 555 0123... */
const INTL_PHONE = /\+\d{1,3}[\s.-]?(?:\(?\d{1,4}\)?[\s.-]?){2,5}\d/;
/** A number after a label: "Téléphone: 77 508 93 44 / 76 ...", "Tel : +216 98 123 456". */
const PHONE_LABEL = /(?:t[ée]l[ée]?phone|t[ée]l|mobile|gsm|phone|whatsapp)(?![\p{L}\p{N}_])[^\d+\n]{0,15}([+\d][\d\s.\-()]{6,20}\d)/iu;

function cleanPhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  // Tunisian prefix: keep the 8 local digits
  if (digits.startsWith('+216') && digits.length === 12) return digits.slice(4);
  if (digits.startsWith('00216') && digits.length === 13) return digits.slice(5);
  if (digits.startsWith('216') && digits.length === 11) return digits.slice(3);
  return digits;
}

export function extractPhone(text: string): string | null {
  // 1) a labelled number (Téléphone, Tel, Mobile...): the most reliable
  const labelled = PHONE_LABEL.exec(text);
  if (labelled) return cleanPhone(labelled[1]);

  // 2) otherwise a Tunisian then international number, first near the top of the CV
  const head = splitLines(text).slice(0, 25).join('\n');
  for (const zone of [head, text]) {
    const tn = TN_PHONE.exec(zone);
    if (tn) return `${tn[1]}${tn[2]}${tn[3]}`; // 8 digits, no separator
    const intl = INTL_PHONE.exec(zone);
    if (intl) return cleanPhone(intl[0]);
  }
  return null;
}

// ---------------------------------------------------------------------------
// 2) Full name (labels, then the first lines)
// ---------------------------------------------------------------------------

const IGNORED_LINE_WORDS = new Set([
  'cv', 'curriculum', 'vitae', 'resume', 'profil', 'profile', 'contact',
  'email', 'e mail', 'tel', 'telephone', 'adresse', 'linkedin', 'github',
  'competences', 'experience', 'experiences', 'formation', 'langues', 'objectif',
  'etat', 'civil', 'etudes', 'professionnelles', 'professionnelle', 'connaissances',
  'informatiques', 'loisirs', 'coordonnees', 'informations', 'personnelles',
  'parcours', 'diplomes', 'certifications', 'projets', 'references', 'centres',
  'interet', 'skills', 'education', 'languages', 'summary', 'about',
]);
const NAME_WORD = /^[A-Za-zÀ-ÿ'’-]{2,}$/;

function looksLikeName(line: string): boolean {
  if (/\p{Nd}/u.test(line) || line.includes('@') || line.toLowerCase().includes('http')) return false;
  const words = line.split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 4) return false;
  if (words.some((w) => IGNORED_LINE_WORDS.has(stripChars(normalize(w), '.:')))) return false;
  if (!words.every((w) => NAME_WORD.test(w))) return false;
  // every word starts with a capital (or the whole line is in capitals)
  return words.every((w) => isUpperChar(w[0]));
}

// Labelled fields: "Nom: DIOP" + "Prénom: Seydina Mouhamed", or "Nom et prénom : ..."
const LAST_NAME_LABEL = /^[^\S\n]*nom(?:\s+de\s+famille)?\s*[:-]\s*(.+)$/im;
const FIRST_NAME_LABEL = /^[^\S\n]*pr[ée]noms?\s*[:-]\s*(.+)$/im;
const FULL_NAME_LABEL = /^[^\S\n]*nom\s*(?:et|&)\s*pr[ée]noms?\s*[:-]\s*(.+)$/im;

function nameFromLabels(text: string): string | null {
  const full = FULL_NAME_LABEL.exec(text);
  if (full && full[1].trim().length <= 60) return title(full[1].trim());

  const last = LAST_NAME_LABEL.exec(text);
  const first = FIRST_NAME_LABEL.exec(text);
  if (last && first) {
    const name = `${first[1].trim()} ${last[1].trim()}`;
    if (name.length <= 60) return title(name);
  }
  return null;
}

export function extractFullName(text: string): string | null {
  const labelled = nameFromLabels(text);
  if (labelled) return labelled;

  const lines = splitLines(text).map((l) => l.trim()).filter(Boolean);
  for (const line of lines.slice(0, 8)) {
    if (looksLikeName(line)) return isUpper(line) ? title(line) : line;
  }
  return null;
}

// ---------------------------------------------------------------------------
// 2 bis) City of residence (Tunisian governorates and towns)
// ---------------------------------------------------------------------------

// [shown name, aliases without accents in lower case]
const TN_CITIES: [string, string[]][] = [
  // Governorates
  ['Tunis', ['tunis']], ['Ariana', ['ariana', "l'ariana"]], ['Ben Arous', ['ben arous']],
  ['Manouba', ['manouba', 'la manouba']], ['Nabeul', ['nabeul']], ['Zaghouan', ['zaghouan']],
  ['Bizerte', ['bizerte']], ['Béja', ['beja']], ['Jendouba', ['jendouba']],
  ['Le Kef', ['le kef', 'kef']], ['Siliana', ['siliana']], ['Sousse', ['sousse']],
  ['Monastir', ['monastir']], ['Mahdia', ['mahdia']], ['Sfax', ['sfax']],
  ['Kairouan', ['kairouan']], ['Kasserine', ['kasserine']], ['Sidi Bouzid', ['sidi bouzid']],
  ['Gabès', ['gabes']], ['Médenine', ['medenine']], ['Tataouine', ['tataouine']],
  ['Gafsa', ['gafsa']], ['Tozeur', ['tozeur']], ['Kébili', ['kebili']],
  // Common towns
  ['La Marsa', ['la marsa', 'marsa']], ['Carthage', ['carthage']],
  ['La Goulette', ['la goulette', 'goulette']], ['Le Bardo', ['le bardo', 'bardo']],
  ['Radès', ['rades']], ['Hammam Lif', ['hammam lif']], ['Hammamet', ['hammamet']],
  ['Kélibia', ['kelibia']], ['Korba', ['korba']], ['Djerba', ['djerba']],
  ['Zarzis', ['zarzis']], ['Ezzahra', ['ezzahra']], ['Mégrine', ['megrine']],
  ['El Mourouj', ['el mourouj', 'mourouj']], ['Ennasr', ['ennasr', 'el nasr']],
  ['La Soukra', ['la soukra', 'soukra']], ['Raoued', ['raoued']], ['Mornag', ['mornag']],
  ['Borj Cédria', ['borj cedria']], ['Hammam Sousse', ['hammam sousse']],
  ['Msaken', ['msaken']], ['Mateur', ['mateur']], ['Grombalia', ['grombalia']],
  ['Menzel Bourguiba', ['menzel bourguiba']], ['Dar Chaabane', ['dar chaabane']],
  ['Beni Khiar', ['beni khiar']], ['Menzel Temime', ['menzel temime']],
];

// Longest aliases first ("hammam sousse" before "sousse"); a stable sort keeps the list order on ties, like Python.
const CITY_PATTERNS = TN_CITIES.flatMap(([shown, aliases]) =>
  aliases.map((alias) => ({ shown, re: new RegExp(`(?<![a-z0-9])${escapeRe(alias)}(?![a-z0-9])`), len: alias.length })),
).sort((a, b) => b.len - a.len);

const ADDRESS_LABEL = /\b(?:adresse|address|ville|domicile|residence|habite|localisation)\b/i;
const BIRTH_WORDS = ['naissance', 'ne le', 'nee le', 'born'];
const FOREIGN_INDICATORS =
  /\b(?:dakar|senegal|abidjan|paris|france|casablanca|maroc|alger|algerie|bamako|mali|conakry|guinee|lome|togo|cotonou|benin|ouagadougou|yaounde|cameroun|douala|kinshasa|congo|canada|montreal|quebec|belgique|bruxelles)\b/i;

function cityIn(zone: string): string | null {
  const norm = normalize(zone);
  if (FOREIGN_INDICATORS.test(norm)) return null;
  return CITY_PATTERNS.find((p) => p.re.test(norm))?.shown ?? null;
}

export function extractCity(text: string): string | null {
  const lines = splitLines(text).map((l) => l.trim()).filter(Boolean);

  // 1) an "Adresse : ..." line (and the next one when it is not another field)
  for (let i = 0; i < lines.length; i++) {
    if (!ADDRESS_LABEL.test(normalize(lines[i]))) continue;
    let zone = lines[i];
    if (i + 1 < lines.length && !lines[i + 1].includes(':')) zone += ` ${lines[i + 1]}`;
    const city = cityIn(zone);
    if (city) return city;
  }

  // 2) otherwise the top of the CV, without places of birth, up to the first section title (towns after it are
  // places of internships or studies, not where the person lives)
  const head: string[] = [];
  for (const l of lines.slice(0, 12)) {
    if (l.length <= 40 && isHeader(l, OTHER_HEADERS)) break;
    if (!BIRTH_WORDS.some((w) => normalize(l).includes(w))) head.push(l);
  }
  return cityIn(head.join(' '));
}

// ---------------------------------------------------------------------------
// 3) Bio
// ---------------------------------------------------------------------------

const BIO_HEADERS = ['profil', 'profile', 'resume', 'a propos', 'apropos', 'about', 'presentation', 'objectif', 'summary', 'a propos de moi'];
const OTHER_HEADERS = [
  'experience', 'formation', 'education', 'competences', 'skills',
  'langues', 'languages', 'projets', 'certifications', 'loisirs',
  "centres d'interet", 'contact', 'diplomes',
];

function isHeader(line: string, headers: string[]): boolean {
  const n = stripChars(normalize(line), ' :.-');
  return headers.some((h) => n === h || (n.startsWith(h) && n.length <= h.length + 20));
}

export function extractBio(text: string): string | null {
  const lines = splitLines(text).map((l) => l.trim());
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || !isHeader(line, BIO_HEADERS) || line.length > 40) continue;
    const block: string[] = [];
    for (const next of lines.slice(i + 1)) {
      if (!next) {
        if (block.length) break;
        continue;
      }
      if (isHeader(next, OTHER_HEADERS) && next.length <= 40) break;
      block.push(next);
    }
    const paragraph = block.join(' ').trim();
    if (paragraph) return paragraph.split(/(?<=[.!?])\s+/).slice(0, 3).join(' ').trim();
  }
  return null;
}

// ---------------------------------------------------------------------------
// 4) Skills: keyword matching on a closed list (the names of the Skill collection)
// ---------------------------------------------------------------------------

export const SKILLS_KEYWORDS: Record<string, string[]> = {
  // Terrain
  'Check-in terrain': ['check in terrain', 'check in', 'checkin', 'pointage terrain'],
  Inventaire: ['inventaire', 'inventaires', 'inventory'],
  Merchandising: ['merchandising', 'merchandiser'],
  'Mise en rayon': ['mise en rayon', 'mise en rayons', 'remplissage rayon', 'rayonnage', 'facing'],
  // Vente
  Négociation: ['negociation', 'negociations', 'negocier', 'negotiation'],
  Prospection: ['prospection', 'prospecter', 'prospecting'],
  'Relation client': ['relation client', 'relations clients', 'service client', 'customer service'],
  'Vente conseil': ['vente conseil', 'conseiller de vente', 'conseillere de vente', 'conseiller commercial', 'vendeur conseil', 'conseil client'],
  // Animation
  'Animation commerciale': ['animation commerciale', 'animation', 'animateur', 'animatrice', 'animation point de vente'],
  'Démonstration produit': ['demonstration produit', 'demonstration de produit', 'demonstrateur', 'demonstratrice', 'demo produit', 'product demo'],
  'Prise de parole': ['prise de parole', 'parler en public', 'public speaking', 'communication orale'],
  Événementiel: ['evenementiel', 'evenement', 'evenements', 'event', 'events'],
  // Gestion
  "Encadrement d'équipe": ["encadrement d'equipe", 'encadrement', "management d'equipe", 'team management', "chef d'equipe", 'team leader'],
  Planification: ['planification', 'planifier', 'planning'],
  Reporting: ['reporting', "rapports d'activite", 'compte rendu'],
  'Suivi budgétaire': ['suivi budgetaire', 'gestion budgetaire', 'budget', 'budgets'],
  // Logistique
  'Gestion des livraisons': ['gestion des livraisons', 'livraison', 'livraisons', 'delivery'],
  'Gestion des stocks': ['gestion des stocks', 'gestion de stock', 'stock', 'stocks'],
  'Planification logistique': ['planification logistique', 'logistique', 'supply chain'],
  'Préparation de commande': ['preparation de commande', 'preparation de commandes', 'preparateur de commande', 'picking'],
  // Langues
  Anglais: ['anglais', 'english'],
  Arabe: ['arabe', 'arabic'],
  Espagnol: ['espagnol', 'spanish'],
  Français: ['francais', 'french'],
  Italien: ['italien', 'italian'],
};

// Compiled once, whole words only ("stockage" never matches "stock").
const SKILL_PATTERNS = Object.entries(SKILLS_KEYWORDS).map(([skill, keywords]) => ({
  skill,
  re: new RegExp(`(?<![a-z0-9])(?:${keywords.map((k) => escapeRe(normalize(k))).join('|')})(?![a-z0-9])`),
}));

export function matchSkills(text: string): string[] {
  const norm = normalize(text);
  return SKILL_PATTERNS.filter((p) => p.re.test(norm)).map((p) => p.skill);
}
