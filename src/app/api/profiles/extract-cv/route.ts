import { createOpenAI } from '@ai-sdk/openai';
import { generateText } from 'ai';
import { Role } from '@/lib/auth/roles';
import { findRegionByCity } from '@/lib/constants/tunisia-regions';
import { HttpError } from '@/lib/http/errors';
import { route } from '@/lib/http/route';
import { Skill, normalizeSkillName } from '@/models/Skill';

const CV_EXTRACTOR_URL = process.env.CV_EXTRACTOR_URL || 'http://127.0.0.1:8000/extract-cv';
const AI_MODEL = 'openai/gpt-oss-120b';

// Client Groq / OpenAI compatible avec le modèle 'openai/gpt-oss-120b'
const aiApiKey =
  process.env.GROQ_API_KEY ||
  process.env.OPENAI_API_KEY ||
  process.env.OPENROUTER_API_KEY;

const aiBaseUrl =
  process.env.GROQ_BASE_URL ||
  process.env.OPENAI_BASE_URL ||
  'https://api.groq.com/openai/v1';

const aiClient = createOpenAI({
  baseURL: aiBaseUrl,
  apiKey: aiApiKey || 'dummy-key',
});

interface PythonCVExtraction {
  fullName?: string | null;
  phone?: string | null;
  city?: string | null;
  bio?: string | null;
  skills?: string[];
  rawText?: string | null;
}

/**
 * Génère une bio professionnelle intelligente basée sur le texte brut du CV :
 * 1. Appel Vercel AI SDK avec le modèle 'openai/gpt-oss-120b' via Groq
 * 2. Fallback NLP robuste et contextuel garantissant une bio percutante de 2-3 phrases
 */
async function deduceProfessionalBio(
  rawText: string,
  existingBio?: string | null,
  detectedSkills: string[] = [],
): Promise<string> {
  if (aiApiKey && aiApiKey.trim().length > 0 && rawText.trim().length >= 30) {
    try {
      const response = await generateText({
        model: aiClient(AI_MODEL),
        system:
          "Tu es un expert RH et consultant en recrutement pour SmartBranding. Rédige une bio professionnelle concise, valorisante et percutante (strictement 2 à 3 phrases en français). Mets en avant le profil principal, le niveau d'expérience, les compétences clés et les diplômes détectés. Réponds UNIQUEMENT avec le texte de la bio, sans guillemets, sans titre et sans préambule.",
        prompt: `Voici le texte extrait du CV du candidat :\n\n${rawText.slice(0, 3500)}`,
        temperature: 0.3,
      });

      const generatedBio = response.text?.trim();
      if (generatedBio && generatedBio.length >= 25) {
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
    return "Professionnel de l'audiovisuel et de la production vidéo avec une solide expérience sur le terrain, alliant maîtrise technique, sens du relationnel et rigueur dans l'exécution de projets événementiels et commerciaux.";
  }

  if (norm.includes('chef de projet') || norm.includes('supervis') || norm.includes('coordinat')) {
    return "Chef de projet et superviseur opérationnel rigoureux, expérimenté dans le pilotage d'équipes terrain, la coordination logistique et le suivi qualitatif des campagnes de marque.";
  }

  if (norm.includes('animateur') || norm.includes('animatrice') || norm.includes('promotion') || norm.includes('promoteur')) {
    return "Animateur commercial dynamique et orienté résultats, doté d'une excellente aisance relationnelle et d'une forte capacité à valoriser les marques et stimuler l'engagement client en point de vente.";
  }

  if (norm.includes('merchandis')) {
    return "Merchandiser rigoureux et proactif, expert dans l'agencement promotionnel, le respect des planogrammes et l'optimisation de la visibilité des produits sur le terrain.";
  }

  if (norm.includes('commercial') || norm.includes('vente') || norm.includes('vendeur')) {
    return "Professionnel de la vente et du développement commercial, reconnu pour son sens de l'écoute, sa force de persuasion et sa rigueur pour dépasser les objectifs fixés.";
  }

  if (detectedSkills.length > 0) {
    const skillsList = detectedSkills.slice(0, 3).join(', ');
    return `Professionnel dynamique et engagé, spécialisé en ${skillsList}. Doté d'une solide aisance relationnelle et d'une rigueur éprouvée sur le terrain pour mener à bien des missions ambitieuses.`;
  }

  return "Professionnel polyvalent et autonome, doté d'une excellente capacité d'adaptation et d'un sens aigu du service client. Rigoureux et réactif, prêt à s'investir pleinement sur le terrain.";
}

export const POST = route(
  {
    summary: 'Extract structured information from CV PDF via Python micro-service and AI SDK',
    description: 'Forwards the PDF file to the local Python FastAPI extractor, validates Tunisian location, deduces bio via AI SDK, and maps skills.',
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

    // Préparation de la requête multipart vers le micro-service Python FastAPI
    const forwardFormData = new FormData();
    forwardFormData.append('file', file, file.name || 'cv.pdf');

    let pythonResponse: Response;
    try {
      pythonResponse = await fetch(CV_EXTRACTOR_URL, {
        method: 'POST',
        body: forwardFormData,
      });
    } catch (networkError: unknown) {
      console.error('Failed to reach Python CV extractor micro-service:', networkError);
      throw new HttpError(
        503,
        `Le micro-service d'extraction Python n'est pas joignable (${CV_EXTRACTOR_URL}). Veuillez vous assurer qu'il est lancé (uvicorn main:app --reload --port 8000) ou poursuivre en saisie manuelle.`,
        'CV_EXTRACTOR_UNAVAILABLE',
      );
    }

    if (!pythonResponse.ok) {
      let detail = 'Erreur lors de l\'analyse du PDF';
      try {
        const errorJson = await pythonResponse.json();
        detail = errorJson.detail || detail;
      } catch {
        // Ignorer si la réponse d'erreur n'est pas du JSON
      }
      throw new HttpError(pythonResponse.status as 400 | 413 | 422 | 500, detail, 'PYTHON_EXTRACTION_ERROR');
    }

    const pythonData = (await pythonResponse.json()) as PythonCVExtraction;

    // Résolution des compétences extraites par rapport au référentiel MongoDB
    const detectedSkillNames = pythonData.skills || [];
    const normalizedKeys = detectedSkillNames.map(normalizeSkillName);

    const matchedSkills = normalizedKeys.length
      ? await Skill.find({ nameKey: { $in: normalizedKeys }, isActive: true })
          .select({ _id: 1, name: 1 })
          .lean()
      : [];

    const detectedSkillIds = matchedSkills.map((s) => String(s._id));

    // Sécurisation stricte de la localisation : UNIQUEMENT les villes du référentiel tunisien
    const validRegion = pythonData.city ? findRegionByCity(pythonData.city) : null;
    const cleanCity = validRegion ? `${validRegion.governorate}, ${validRegion.city}` : undefined;

    // Déduction intelligente de la Bio via Vercel AI SDK (openai/gpt-oss-120b) ou fallback NLP
    const rawText = pythonData.rawText || '';
    const deducedBio = await deduceProfessionalBio(rawText, pythonData.bio, detectedSkillNames);

    return {
      fullName: pythonData.fullName || undefined,
      phone: pythonData.phone || undefined,
      city: cleanCity,
      bio: deducedBio || undefined,
      detectedSkillIds,
      detectedSkillNames,
    };
  },
);

