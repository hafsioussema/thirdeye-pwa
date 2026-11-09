import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { APICallError, generateText, Output, type ModelMessage } from 'ai';
import { z } from 'zod';
import { env } from '../env';
import { HttpError } from '../http/errors';
import { ASSET_CONDITIONS } from '../logistics/schemas';

/**
 * The one door to an AI model for logistics (Google Gemini, free tier first), through the Vercel AI SDK like the rest
 * of the app. Server side only: the key never reaches the browser. The models in GEMINI_MODELS are tried in order; the
 * next one takes over when one is out of quota, overloaded, unknown, too slow or answers off schema. Nothing is logged
 * but the kind of failure.
 */
export const aiAvailable = () => Boolean(env().geminiApiKey);

/** The first model in GEMINI_MODELS that answers in `schema`. */
async function firstAnswer<T>(task: string, schema: z.ZodType<T>, messages: ModelMessage[]): Promise<T & { model: string }> {
  const { geminiApiKey: apiKey, geminiModels } = env();
  if (!apiKey) throw new HttpError(503, 'AI is not set up on this server', 'AI_UNAVAILABLE');
  const google = createGoogleGenerativeAI({ apiKey });
  for (const model of geminiModels) {
    try {
      const { output } = await generateText({
        model: google(model),
        messages,
        output: Output.object({ schema }),
        temperature: 0,
        maxRetries: 1, // one more try on a passing server error, then the next model
        abortSignal: AbortSignal.timeout(20_000),
      });
      return { ...output, model };
    } catch (e) {
      if (APICallError.isInstance(e) && (e.statusCode === 401 || e.statusCode === 403)) throw new HttpError(503, 'The AI key was refused', 'AI_UNAVAILABLE');
      console.error(`${task} failed`, model, e instanceof Error ? e.name : 'unknown');
    }
  }
  throw new HttpError(503, `No AI model could do it right now (${task})`, 'AI_UNAVAILABLE');
}

// ---- Lot 4: reading a delivery note ----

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

const NOTE_PROMPT = `Tu lis la photo d'un bon de livraison de matériel de stand promotionnel (comptoirs, roll-ups, totems, écrans, frigos...).
Une ligne par ligne du bon, écrite à la main ou imprimée, dans l'ordre : si le bon répète un article sur plusieurs lignes, recopie chaque ligne.
La référence est le code imprimé devant ou après l'article (souvent 6 caractères). N'invente rien : chaîne vide si illisible.
Ignore les signatures, les adresses, les téléphones et les noms de personnes.`;

export const readDeliveryNote = (image: Buffer, mimeType: string): Promise<ReadNote> =>
  firstAnswer('Delivery note reading', read, [{ role: 'user', content: [{ type: 'file', data: image, mediaType: mimeType }, { type: 'text', text: NOTE_PROMPT }] }]);

// ---- Lot 6: what a photo of a piece says about its condition ----

const damage = z.object({
  condition: z.enum(ASSET_CONDITIONS).describe("good : intact ; worn : usure normale, utilisable ; damaged : cassé, fissuré, enfoncé, à réparer"),
  summary: z.string().describe('ce qui se voit, en une phrase courte, sans inventer'),
});
const DAMAGE_PROMPT = `Tu regardes la photo d'une pièce de matériel de stand promotionnel (comptoir, roll-up, totem, écran, frigo...) au retour d'une campagne.
Dis dans quel état elle est d'après ce qui se voit. Si la photo ne permet pas de juger, réponds good et dis-le dans la phrase.
Ignore les personnes, les visages et les textes qui ne concernent pas la pièce.`;

/** A proposal for the person checking the piece: they keep the last word. */
export const assessDamage = (image: Buffer, mimeType: string) =>
  firstAnswer('Damage check', damage, [{ role: 'user', content: [{ type: 'file', data: image, mediaType: mimeType }, { type: 'text', text: DAMAGE_PROMPT }] }]);

// ---- Lot 3: the load space of a van missing from the catalogue ----

// Asked in mm, as the makers' sheets give it (asked in cm, models still answer in mm half the time).
const cargo = z.object({
  l: z.number().describe('longueur utile au plancher, en mm'),
  w: z.number().describe('largeur entre les passages de roues, en mm'),
  h: z.number().describe('hauteur utile, en mm'),
  note: z.string().describe('version retenue (empattement, toit) en une phrase courte'),
});
// What a van's load space can be: anything outside is a wrong answer, not a big van.
const PLAUSIBLE = { l: [100, 1400], w: [80, 260], h: [80, 300] } as const;

export async function vehicleCargo(name: string) {
  const out = await firstAnswer('Vehicle size', cargo, [{
    role: 'user',
    content: `Dimensions intérieures de l'espace de chargement du véhicule utilitaire « ${name.replace(/[«»"]/g, '')} », d'après la fiche du constructeur.
Si plusieurs versions existent, prends la plus courante. Réponds en millimètres entiers.`,
  }]);
  const cm = { l: Math.round(out.l / 10), w: Math.round(out.w / 10), h: Math.round(out.h / 10) };
  const ok = (Object.keys(PLAUSIBLE) as (keyof typeof PLAUSIBLE)[]).every((k) => cm[k] >= PLAUSIBLE[k][0] && cm[k] <= PLAUSIBLE[k][1]);
  if (!ok) throw new HttpError(422, 'The proposed size does not look like a van: type it in', 'AI_IMPLAUSIBLE');
  return { ...cm, note: out.note.slice(0, 200), model: out.model };
}

const readReceipt = z.object({
  amount: z.coerce.number().nullable().catch(null),
  date: z.string().catch(''),
  supplier: z.string().catch(''),
  reference: z.string().catch(''),
  category: z.string().catch(''),
});
export type ReadReceiptNote = z.infer<typeof readReceipt> & { model: string };

/** The JSON object in a model's answer, even wrapped in ```json fences or prose; throws when there is none. */
function jsonIn(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new SyntaxError('No JSON object in the answer');
  return JSON.parse(text.slice(start, end + 1));
}

const RECEIPT_PROMPT = `Tu lis la photo ou le scan d'un justificatif de dépense en Tunisie (ticket de caisse, reçu de paiement, note de frais ou facture).
Réponds uniquement avec un objet JSON strict :
{"amount": montant total TTC ou net à payer en Dinars Tunisiens (TND) (nombre décimal positif, ex: 145.500),
"date": date au format AAAA-MM-JJ (ex: 2026-03-12),
"supplier": raison sociale ou nom du magasin, commerçant ou prestataire,
"reference": numéro de facture, reçu ou transaction si présent,
"category": une catégorie parmi "espaces", "promoteurs", "materiel", "logistique", "autre" selon la nature des achats}.
Règles :
- amount: prends le montant TOTAL TTC ou Net à payer en TND/DT. N'invente rien : null si absent ou illisible.
- date: AAAA-MM-JJ. Chaîne vide si absente ou illisible.
- supplier: nom de l'enseigne ou entreprise. Chaîne vide si absent.
- reference: référence/numéro de pièce. Chaîne vide si absent.
- category: materiel (goodies, kakemonos, comptoirs, impression supports, fournitures), logistique (transport, livraison, carburant, entrepôt), espaces (location stand, galerie commerciale), promoteurs (salaires, honoraires d'animation), autre (divers, repas, etc.).
N'invente rien.`;

const RECEIPT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    amount: { type: 'NUMBER' },
    date: { type: 'STRING' },
    supplier: { type: 'STRING' },
    reference: { type: 'STRING' },
    category: { type: 'STRING' },
  },
  required: ['supplier'],
};

async function askReceipt(model: string, key: string, image: Buffer, mimeType: string): Promise<ReadReceiptNote | 'retry' | null> {
  const jsonMode = !model.startsWith('gemma');
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mimeType, data: image.toString('base64') } }, { text: RECEIPT_PROMPT }] }],
        generationConfig: { temperature: 0, ...(jsonMode && { responseMimeType: 'application/json', responseSchema: RECEIPT_SCHEMA }) },
      }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return null;
  }
  if (res.status === 401 || res.status === 403) throw new HttpError(503, 'The AI key was refused', 'AI_UNAVAILABLE');
  if (res.status >= 500) return 'retry';
  if (!res.ok) return null;
  const body = (await res.json().catch(() => null)) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] } | null;
  const text = body?.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? '').join('') ?? '';
  try {
    const parsed = readReceipt.safeParse(jsonIn(text));
    return parsed.success ? { ...parsed.data, model } : null;
  } catch {
    return null;
  }
}

export async function readReceiptGemini(image: Buffer, mimeType: string): Promise<ReadReceiptNote> {
  const { geminiApiKey: key, geminiModels } = env();
  if (!key) throw new HttpError(503, 'AI is not set up on this server', 'AI_UNAVAILABLE');
  for (const model of geminiModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const out = await askReceipt(model, key, image, mimeType);
      if (out === 'retry' && attempt === 0) { await new Promise((r) => setTimeout(r, 800)); continue; }
      if (out && out !== 'retry') return out;
      break;
    }
  }
  throw new HttpError(503, 'No AI model could read the receipt right now', 'AI_UNAVAILABLE');
}
