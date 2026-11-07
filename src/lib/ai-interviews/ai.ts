import { createGroq } from '@ai-sdk/groq';
import { generateText, Output } from 'ai';
import { z } from 'zod';
import { env } from '@/lib/env';
import type { AiAnalysis, AiCriteria } from '@/models/AiInterview';

/**
 * The three AI steps of a recorded interview, all on Groq's free tier through the key the app already has
 * (GROQ_API_KEY): questions (LLM), transcription (Whisper) and analysis (LLM). Each step has a fallback so the
 * interview never blocks when the key is missing or the quota is used up.
 *
 * Only the offer and the answers' text are sent: no name, no e-mail, no audio for the analysis.
 */

export interface OfferFacts {
  title: string;
  description: string;
  skills: string[];
  minLevel: string;
}

/** Model text goes on screen: no em or en dashes (project copy rule), no stray whitespace, bounded length. */
const clean = (s: string, max: number) => s.replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim().slice(0, max);

const groq = () => {
  const { groqApiKey } = env();
  return groqApiKey ? createGroq({ apiKey: groqApiKey }) : null;
};

// --- Questions --------------------------------------------------------------------------------------------------

/** Used when the model is unavailable: general questions plus one on the first required skill. */
export function fallbackQuestions(offer: OfferFacts): string[] {
  const skill = offer.skills[0];
  return [
    `Présentez-vous en quelques phrases et dites pourquoi la mission « ${offer.title} » vous intéresse.`,
    skill
      ? `Racontez une situation concrète où vous avez utilisé la compétence « ${skill} ». Qu'avez-vous fait et quel a été le résultat ?`
      : 'Racontez une mission terrain que vous avez menée. Qu\'avez-vous fait et quel a été le résultat ?',
    'Un client est mécontent devant votre stand. Comment réagissez-vous ?',
  ];
}

const questionsOutput = z.object({ questions: z.array(z.string().min(10).max(300)).length(3) });

export async function generateQuestions(offer: OfferFacts): Promise<{ questions: string[]; source: 'AI' | 'RULES' }> {
  const client = groq();
  if (client) {
    try {
      const { output } = await generateText({
        model: client(env().groqModel),
        system: [
          "Tu prépares un court entretien vidéo de recrutement pour un agent terrain (animation, vente, merchandising) en Tunisie.",
          "Écris exactement 3 questions en français, simples, à l'oral, auxquelles on répond en 2 minutes.",
          "1 : motivation pour la mission. 2 : une expérience concrète liée aux compétences demandées. 3 : une mise en situation sur le terrain.",
          'Pas de question sur la vie privée, la santé, la religion, la famille ou l\'origine. Pas de tirets longs, pas d\'emoji.',
        ].join('\n'),
        prompt: `Offre (JSON) :\n${JSON.stringify({ titre: offer.title, description: offer.description.slice(0, 1500), competences: offer.skills, niveau: offer.minLevel })}`,
        output: Output.object({ schema: questionsOutput }),
        maxOutputTokens: 800,
        temperature: 0.4,
        abortSignal: AbortSignal.timeout(20_000),
      });
      return { questions: output.questions.map((q) => clean(q, 300)), source: 'AI' };
    } catch (e) {
      console.warn('AI interview questions: model unavailable, using the question bank', e instanceof Error ? e.name : 'unknown');
    }
  }
  return { questions: fallbackQuestions(offer), source: 'RULES' };
}

// --- Transcription ----------------------------------------------------------------------------------------------

/**
 * What Whisper writes when it hears no speech (silence, a beep, background noise): subtitle credits learnt from its
 * training videos. Such a "transcript" means nothing was said.
 */
export const WHISPER_NOISE = /^\W*$|^\W*(sous-titr|merci d'avoir regard|abonnez-vous)[^.!?]{0,80}[.!?]?\W*$|amara\.org/i;

/** Whisper is called again after a network error, a timeout, a quota (429) or a server error (5xx), never past this. */
const TRANSCRIBE_ATTEMPTS = 3;
const TRANSCRIBE_BUDGET_MS = 45_000;

/**
 * Groq Whisper (free tier), on an audio file or the sound track of a video (WebM, MP4). Null when there is no key or
 * Groq still fails after the retries: the caller then keeps the browser's transcript or marks the answer FAILED.
 */
export async function transcribe(audio: Uint8Array, mimeType: string, attempts = TRANSCRIBE_ATTEMPTS): Promise<string | null> {
  const { groqApiKey } = env();
  if (!groqApiKey) return null;
  const ext = mimeType.includes('mp4') ? 'mp4' : mimeType.includes('ogg') ? 'ogg' : mimeType.includes('mpeg') ? 'mp3' : 'webm';
  const form = new FormData();
  form.append('file', new Blob([audio as BlobPart], { type: mimeType }), `answer.${ext}`);
  form.append('model', 'whisper-large-v3-turbo');
  form.append('language', 'fr');
  form.append('response_format', 'json');
  const startedAt = Date.now();
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let retry = true;
    try {
      const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { authorization: `Bearer ${groqApiKey}` },
        body: form,
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) {
        retry = res.status === 429 || res.status >= 500; // any other 4xx would fail the same way again
        throw new Error(`Whisper ${res.status}`);
      }
      const { text } = (await res.json()) as { text?: string };
      const heard = clean(text ?? '', 6000);
      return WHISPER_NOISE.test(heard) ? '' : heard;
    } catch (e) {
      console.warn(`AI interview transcription failed (attempt ${attempt}/${attempts})`, e instanceof Error ? e.message : 'unknown');
    }
    if (!retry || Date.now() - startedAt > TRANSCRIBE_BUDGET_MS) break;
    if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
  }
  return null;
}

// --- Analysis ---------------------------------------------------------------------------------------------------

export interface AnswerFacts {
  index: number;
  question: string;
  transcript: string;
  durationSeconds: number;
  /** There is a recording but no transcript could be made: this answer can't be scored. */
  failed?: boolean;
}

const one5 = z.number().int().min(1).max(5);
const analysisOutput = z.object({
  criteria: z.object({ relevance: one5, skills: one5, examples: one5, clarity: one5, motivation: one5 }),
  perQuestion: z.array(z.object({ index: z.number().int().min(0), score: one5, comment: z.string().max(400) })),
  overall: z.number().int().min(0).max(100),
  summary: z.string().max(900),
  strengths: z.array(z.string().max(200)).max(4),
  concerns: z.array(z.string().max(200)).max(4),
  followUps: z.array(z.string().max(250)).max(4),
});

const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

/**
 * Some recordings have no transcript yet: no score at all rather than a low one, since nothing is known about these
 * answers. The project manager watches the videos and can run the analysis again.
 */
export function incompleteAnalysis(answers: AnswerFacts[]): AiAnalysis {
  const failed = answers.filter((a) => a.failed).length;
  return {
    ...fallbackAnalysis(answers.filter((a) => !a.failed)),
    perQuestion: answers.map((a) =>
      a.failed
        ? { index: a.index, comment: 'Transcription indisponible : regardez la vidéo.' }
        : { index: a.index, comment: 'En attente des autres transcriptions.' },
    ),
    overall: 0,
    summary: `${failed} réponse(s) sur ${answers.length} n'ont pas pu être transcrites (réseau ou quota). Ce n'est pas une absence de réponse : regardez les vidéos et relancez l'analyse.`,
    incomplete: true,
  };
}

/** Used when the model is unavailable: a score from how much was said (about 150 words fills two minutes). */
export function fallbackAnalysis(answers: AnswerFacts[]): AiAnalysis {
  const perQuestion = answers.map((a) => {
    const w = words(a.transcript);
    const score = w === 0 ? 1 : w < 30 ? 2 : w < 80 ? 3 : w < 140 ? 4 : 5;
    return { index: a.index, score, comment: w === 0 ? 'Aucune réponse entendue.' : `Réponse de ${w} mots.` };
  });
  const avg = perQuestion.reduce((s, q) => s + q.score, 0) / Math.max(1, perQuestion.length);
  const level = Math.max(1, Math.min(5, Math.round(avg)));
  const criteria: AiCriteria = { relevance: level, skills: level, examples: level, clarity: level, motivation: level };
  return {
    criteria,
    perQuestion,
    overall: Math.round(((avg - 1) / 4) * 100),
    summary: "Analyse par IA indisponible : les notes viennent seulement de la longueur des réponses. Regardez les vidéos avant de décider.",
    strengths: [],
    concerns: [],
    followUps: [],
    source: 'RULES',
    analyzedAt: new Date(),
  };
}

export async function analyzeAnswers(offer: OfferFacts, answers: AnswerFacts[]): Promise<AiAnalysis> {
  if (answers.some((a) => a.failed)) return incompleteAnalysis(answers);
  const client = groq();
  if (client && answers.some((a) => words(a.transcript) > 0)) {
    try {
      const model = env().groqModel;
      const { output } = await generateText({
        model: client(model),
        system: [
          "Tu aides un chef de projet à préparer sa décision de recrutement d'un agent terrain en Tunisie.",
          "Tu reçois l'offre et la transcription écrite des réponses du candidat à un entretien vidéo.",
          "Évalue seulement le contenu des réponses, de 1 à 5 : pertinence (relevance), compétences démontrées pour l'offre (skills),",
          'exemples concrets (examples), clarté (clarity), motivation (motivation). Donne une note de 1 à 5 et un commentaire court par question.',
          "overall : note globale de 0 à 100. summary : 2 ou 3 phrases. strengths et concerns : 2 à 4 points courts. followUps : 2 à 4 questions à poser à l'entretien humain.",
          "N'évalue jamais l'accent, la grammaire orale, le genre, l'âge ou l'origine. Une transcription peut contenir des erreurs de reconnaissance vocale : ne les reproche pas.",
          'Une réponse vide vaut 1. Tu ne décides pas : tu aides le chef de projet. Français simple, sans tirets longs, sans emoji, sans markdown.',
        ].join('\n'),
        prompt: `Offre et réponses (JSON) :\n${JSON.stringify({
          offre: { titre: offer.title, description: offer.description.slice(0, 1200), competences: offer.skills, niveau: offer.minLevel },
          reponses: answers.map((a) => ({ index: a.index, question: a.question, dureeSecondes: a.durationSeconds, transcription: a.transcript.slice(0, 2500) })),
        })}`,
        output: Output.object({ schema: analysisOutput }),
        maxOutputTokens: 1800,
        temperature: 0.2,
        abortSignal: AbortSignal.timeout(30_000),
      });
      return {
        criteria: output.criteria,
        perQuestion: answers.map((a) => {
          const q = output.perQuestion.find((p) => p.index === a.index);
          return { index: a.index, score: q?.score ?? 1, comment: clean(q?.comment ?? '', 400) };
        }),
        overall: output.overall,
        summary: clean(output.summary, 900),
        strengths: output.strengths.map((s) => clean(s, 200)),
        concerns: output.concerns.map((s) => clean(s, 200)),
        followUps: output.followUps.map((s) => clean(s, 250)),
        source: 'AI',
        model,
        analyzedAt: new Date(),
      };
    } catch (e) {
      console.warn('AI interview analysis: model unavailable, scoring from answer length', e instanceof Error ? e.name : 'unknown');
    }
  }
  return fallbackAnalysis(answers);
}
