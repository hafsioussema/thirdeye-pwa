import { createOpenAI } from '@ai-sdk/openai';
import { generateText } from 'ai';
import { Role } from '@/lib/auth/roles';
import { findRegionByCity } from '@/lib/constants/tunisia-regions';
import { extractCv } from '@/lib/cv/extract';
import { pdfText } from '@/lib/cv/pdf-text';
import { env } from '@/lib/env';
import { HttpError } from '@/lib/http/errors';
import { route } from '@/lib/http/route';
import { Skill, normalizeSkillName } from '@/models/Skill';

const AI_MODEL = 'openai/gpt-oss-120b';

/**
 * Génère une bio professionnelle intelligente basée sur le texte brut du CV :
 * 1. Appel Vercel AI SDK avec le modèle 'openai/gpt-oss-120b' via Groq
 * 2. Fallback NLP robuste et contextuel garantissant une bio percutante de 2-3 phrases
 */
/** A sentence that talks about the candidate instead of letting them speak: "Il…", "Elle…", "Le candidat…". */
const THIRD_PERSON = /(?:^|[.!?]\s+|,\s*)(?:il|elle|ils|elles|le candidat|la candidate|ce candidat|cette candidate)\s/iu;

async function deduceProfessionalBio(
  rawText: string,
  existingBio?: string | null,
  detectedSkills: string[] = [],
): Promise<string> {
  const { aiApiKey, aiBaseUrl } = env();
  if (aiApiKey && aiApiKey.trim().length > 0 && rawText.trim().length >= 30) {
    try {
      // Client Groq / OpenAI compatible avec le modèle 'openai/gpt-oss-120b'
      const aiClient = createOpenAI({ baseURL: aiBaseUrl, apiKey: aiApiKey });
      const response = await generateText({
        model: aiClient(AI_MODEL),
        system:
          "Tu aides un candidat à rédiger la présentation de son profil professionnel sur SmartBranding. Rédige une bio concise, valorisante et percutante (strictement 2 à 3 phrases en français), À LA PREMIÈRE PERSONNE, comme si le candidat se présentait lui-même : « Je suis… », « J'ai réalisé… », « Je maîtrise… ». N'emploie jamais « il », « elle », « le candidat » ni son nom. Garde le genre indiqué par le CV (par exemple « Étudiante » donne « Je suis étudiante ») ; s'il n'est pas indiqué, tourne les phrases pour éviter l'accord. Mets en avant le profil principal, le niveau d'expérience, les compétences clés et les diplômes détectés. Réponds UNIQUEMENT avec le texte de la bio, sans guillemets, sans titre et sans préambule.",
        prompt: `Voici le texte extrait de mon CV :\n\n${rawText.slice(0, 3500)}`,
        temperature: 0.3,
      });

      const generatedBio = response.text?.trim();
      // The agent signs this bio: a third-person answer ("Elle a réalisé…") is not used.
      if (generatedBio && generatedBio.length >= 25 && !THIRD_PERSON.test(generatedBio)) {
        return generatedBio;
      }
    } catch (aiErr) {
      console.warn("Appel Vercel AI SDK non disponible ou quota dépassé (fallback NLP activé):", aiErr);
    }
  }

  // Si le micro-service a déjà extrait un paragraphe de présentation valide et suffisamment long
  if (existingBio && existingBio.trim().length >= 30) {
    return existingBio.trim();
  }

  // Fallback NLP intelligent basé sur l'analyse sémantique du texte brut
  return generateSmartFallbackBio(rawText, detectedSkills);
}

function generateSmartFallbackBio(rawText: string, detectedSkills: string[]): string {
  const norm = rawText
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (norm.includes('audiovisuel') || norm.includes('video') || norm.includes('cadreur') || norm.includes('monteur')) {
    return "Je travaille dans l'audiovisuel et la production vidéo, avec une solide expérience du terrain. J'allie maîtrise technique, sens du relationnel et rigueur dans la réalisation de projets événementiels et commerciaux.";
  }

  if (norm.includes('chef de projet') || norm.includes('supervis') || norm.includes('coordinat')) {
    return "Je pilote des équipes terrain et des projets opérationnels. J'ai l'expérience de la coordination logistique et du suivi qualité des campagnes de marque.";
  }

  if (norm.includes('animateur') || norm.includes('animatrice') || norm.includes('promotion') || norm.includes('promoteur')) {
    return "J'anime des opérations commerciales en point de vente avec dynamisme et le goût des résultats. Mon aisance relationnelle m'aide à valoriser les marques et à engager les clients.";
  }

  if (norm.includes('merchandis')) {
    return "Je fais du merchandising avec rigueur et initiative : agencement promotionnel, respect des planogrammes et visibilité des produits en rayon.";
  }

  if (norm.includes('commercial') || norm.includes('vente') || norm.includes('vendeur')) {
    return "Je travaille dans la vente et le développement commercial. Mon sens de l'écoute, ma force de persuasion et ma rigueur m'aident à dépasser les objectifs fixés.";
  }

  if (detectedSkills.length > 0) {
    const skillsList = detectedSkills.slice(0, 3).join(', ');
    return `Mes points forts : ${skillsList}. J'ai une bonne aisance relationnelle et la rigueur du terrain pour mener à bien des missions exigeantes.`;
  }

  return "J'ai envie de m'investir pleinement sur le terrain, avec une grande capacité d'adaptation et un vrai sens du service client. Je travaille avec rigueur, autonomie et réactivité.";
}

export const POST = route(
  {
    summary: 'Extract structured information from a CV PDF',
    description: 'Reads the PDF text (unpdf) and extracts name, phone, city, bio and skills by rules (src/lib/cv), keeps only Tunisian towns, maps skills to the Skill collection and writes the bio with the AI SDK when a key is set. 400 unreadable PDF, 422 scanned PDF (no text).',
    access: [Role.PROJECT_MANAGER, Role.SALES_PROMOTER],
    allowRestricted: true,
  },
  async ({ req }) => {
    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      throw new HttpError(400, 'Invalid multipart/form-data', 'INVALID_FORM_DATA');
    }

    const file = formData.get('file');
    if (!file || typeof file === 'string' || !(file instanceof Blob)) {
      throw new HttpError(400, 'Un fichier PDF est requis sous le champ "file"', 'FILE_REQUIRED');
    }

    // Validation du format
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      throw new HttpError(400, 'Seuls les fichiers au format PDF sont acceptés', 'INVALID_FILE_TYPE');
    }

    // Limite de taille à 5 Mo
    const maxSizeBytes = 5 * 1024 * 1024;
    if (file.size > maxSizeBytes) {
      throw new HttpError(400, 'Le fichier PDF ne doit pas dépasser 5 Mo', 'FILE_TOO_LARGE');
    }

    // Lecture du PDF et extraction par règles, dans Next (src/lib/cv) : plus de micro-service Python à lancer.
    let rawText: string;
    try {
      rawText = await pdfText(new Uint8Array(await file.arrayBuffer()));
    } catch {
      throw new HttpError(400, 'Impossible de lire ce PDF (fichier corrompu ?).', 'INVALID_PDF');
    }
    // En dessous de 30 caractères, le PDF est une image (scan) : pas de texte à lire, saisie manuelle.
    if (rawText.length < 30) {
      throw new HttpError(422, 'Aucun texte détecté : le PDF semble scanné (image). Saisissez les informations manuellement.', 'SCANNED_PDF');
    }
    const extracted = extractCv(rawText);

    // Résolution des compétences extraites par rapport au référentiel MongoDB
    const detectedSkillNames = extracted.skills || [];
    const normalizedKeys = detectedSkillNames.map(normalizeSkillName);

    const matchedSkills = normalizedKeys.length
      ? await Skill.find({ nameKey: { $in: normalizedKeys }, isActive: true })
          .select({ _id: 1, name: 1 })
          .lean()
      : [];

    const detectedSkillIds = matchedSkills.map((s) => String(s._id));

    // Sécurisation stricte de la localisation : UNIQUEMENT les villes du référentiel tunisien
    const validRegion = extracted.city ? findRegionByCity(extracted.city) : null;
    const cleanCity = validRegion ? `${validRegion.governorate}, ${validRegion.city}` : undefined;

    // Déduction intelligente de la Bio via Vercel AI SDK (openai/gpt-oss-120b) ou fallback NLP
    const deducedBio = await deduceProfessionalBio(rawText, extracted.bio, detectedSkillNames);

    return {
      fullName: extracted.fullName || undefined,
      phone: extracted.phone || undefined,
      city: cleanCity,
      bio: deducedBio || undefined,
      detectedSkillIds,
      detectedSkillNames,
    };
  },
);

