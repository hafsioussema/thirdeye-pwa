import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { APICallError, generateText, Output } from 'ai';
import { z } from 'zod';
import { env } from '../env';
import { HttpError } from '../http/errors';

/**
 * The one door to an AI model for logistics (Google Gemini, free tier first), through the Vercel AI SDK like the rest
 * of the app. Server side only: the key never reaches the browser. The models in GEMINI_MODELS are tried in order; the
 * next one takes over when one is out of quota, overloaded, unknown, too slow or answers off schema. Nothing is logged
 * but the kind of failure.
 */
export const aiAvailable = () => Boolean(env().geminiApiKey);

// The answer's shape: Gemini is held to it (structured output) and the SDK checks it again with this schema.
const read = z.object({
  number: z.string().describe('numéro du bon, chaîne vide si illisible'),
  date: z.string().describe('date au format AAAA-MM-JJ, chaîne vide si illisible'),
  supplier: z.string().describe('transporteur ou fournisseur, chaîne vide si illisible'),
  lines: z.array(z.object({
    designation: z.string().describe('nom du matériel tel qu’écrit'),
    quantity: z.number(),
    reference: z.string().describe('référence ou code si présent, sinon chaîne vide'),
  })),
});
export type ReadNote = z.infer<typeof read> & { model: string };

const PROMPT = `Tu lis la photo d'un bon de livraison de matériel de stand promotionnel (comptoirs, roll-ups, totems, écrans, frigos...).
Une ligne par article livré, écrite à la main ou imprimée. N'invente rien : chaîne vide si illisible.
Ignore les signatures, les adresses, les téléphones et les noms de personnes.`;

export async function readDeliveryNote(image: Buffer, mimeType: string): Promise<ReadNote> {
  const { geminiApiKey: apiKey, geminiModels } = env();
  if (!apiKey) throw new HttpError(503, 'AI is not set up on this server', 'AI_UNAVAILABLE');
  const google = createGoogleGenerativeAI({ apiKey });
  for (const model of geminiModels) {
    try {
      const { output } = await generateText({
        model: google(model),
        messages: [{ role: 'user', content: [{ type: 'file', data: image, mediaType: mimeType },{ type: 'text', text: PROMPT }] }],
        output: Output.object({ schema: read }),
        temperature: 0,
        maxRetries: 1, // one more try on a passing server error, then the next model
        abortSignal: AbortSignal.timeout(20_000),
      });
      return { ...output, model };
    } catch (e) {
      if (APICallError.isInstance(e) && (e.statusCode === 401 || e.statusCode === 403)) throw new HttpError(503, 'The AI key was refused', 'AI_UNAVAILABLE');
      console.error('Delivery note reading failed', model, e instanceof Error ? e.name : 'unknown');
    }
  }
  throw new HttpError(503, 'No AI model could read the note right now', 'AI_UNAVAILABLE');
}
