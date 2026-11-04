import { z } from 'zod';
import { env } from '../env';
import { HttpError } from '../http/errors';

/**
 * The one door to an AI model (Google Gemini, free tier first). Swapping provider later means changing this file only.
 * Server side only: the key never reaches the browser. The models in GEMINI_MODELS are tried in order; the next one
 * takes over when one is out of quota, overloaded, unknown or refuses the request shape. Nothing here is logged.
 */
export const aiAvailable = () => Boolean(env().geminiApiKey);

const read = z.object({
  number: z.string().catch(''),
  date: z.string().catch(''),
  supplier: z.string().catch(''),
  lines: z
    .array(z.object({ designation: z.string(), quantity: z.coerce.number().catch(1), reference: z.string().catch('') }))
    .catch([]),
});
export type ReadNote = z.infer<typeof read> & { model: string };

const PROMPT = `Tu lis la photo d'un bon de livraison de matériel de stand promotionnel (comptoirs, roll-ups, totems, écrans, frigos...).
Réponds uniquement avec un objet JSON : {"number": numéro du bon, "date": date au format AAAA-MM-JJ, "supplier": transporteur ou fournisseur,
"lines": [{"designation": nom du matériel tel qu'écrit, "quantity": nombre, "reference": référence ou code si présent}]}.
Une ligne par article livré, écrite à la main ou imprimée. N'invente rien : chaîne vide si illisible.
Ignore les signatures, les adresses, les téléphones et les noms de personnes.`;

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    number: { type: 'STRING' },
    date: { type: 'STRING' },
    supplier: { type: 'STRING' },
    lines: {
      type: 'ARRAY',
      items: { type: 'OBJECT', properties: { designation: { type: 'STRING' }, quantity: { type: 'NUMBER' }, reference: { type: 'STRING' } }, required: ['designation', 'quantity'] },
    },
  },
  required: ['lines'],
};

/** The JSON object in a model's answer (Gemma has no JSON mode and may wrap it in a code fence). */
function jsonIn(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  return start >= 0 && end > start ? JSON.parse(text.slice(start, end + 1)) : null;
}

/** One model's reading, 'retry' after a server error, or null when this model cannot do it (quota, unknown, refused). */
async function ask(model: string, key: string, image: Buffer, mimeType: string): Promise<ReadNote | 'retry' | null> {
  // Gemma models take no JSON mode: they get the prompt only, and the JSON is cut out of their answer.
  const jsonMode = !model.startsWith('gemma');
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mimeType, data: image.toString('base64') } }, { text: PROMPT }] }],
        generationConfig: { temperature: 0, ...(jsonMode && { responseMimeType: 'application/json', responseSchema: SCHEMA }) },
      }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return null; // timeout or network
  }
  if (res.status === 401 || res.status === 403) throw new HttpError(503, 'The AI key was refused', 'AI_UNAVAILABLE');
  if (res.status >= 500) return 'retry';
  if (!res.ok) return null; // quota (429), unknown model (404), unsupported options (400)
  const body = (await res.json().catch(() => null)) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] } | null;
  // Thinking models send their reasoning as `thought` parts first: only the answer counts.
  const text = body?.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? '').join('') ?? '';
  try {
    const parsed = read.safeParse(jsonIn(text));
    return parsed.success ? { ...parsed.data, model } : null;
  } catch {
    return null; // unreadable answer
  }
}

export async function readDeliveryNote(image: Buffer, mimeType: string): Promise<ReadNote> {
  const { geminiApiKey: key, geminiModels } = env();
  if (!key) throw new HttpError(503, 'AI is not set up on this server', 'AI_UNAVAILABLE');
  for (const model of geminiModels) {
    // A server error (5xx) gets one more try on the same model before the next one takes over: they come and go.
    for (let attempt = 0; attempt < 2; attempt++) {
      const out = await ask(model, key, image, mimeType);
      if (out === 'retry' && attempt === 0) { await new Promise((r) => setTimeout(r, 800)); continue; }
      if (out && out !== 'retry') return out;
      break;
    }
  }
  throw new HttpError(503, 'No AI model could read the note right now', 'AI_UNAVAILABLE');
}

const readReceipt = z.object({
  amount: z.coerce.number().nullable().catch(null),
  date: z.string().catch(''),
  supplier: z.string().catch(''),
  reference: z.string().catch(''),
  category: z.string().catch(''),
});
export type ReadReceiptNote = z.infer<typeof readReceipt> & { model: string };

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
