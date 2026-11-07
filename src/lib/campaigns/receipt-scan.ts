import { z } from 'zod';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { readReceiptGemini } from '../ai/gemini';
import { pdfText } from '../cv/pdf-text';
import { dayString, isRealDay, today } from '../teams/days';
import { askCampaignAi, campaignAiEnabled } from './ai';
import { sniffType } from './receipt-store';
import type { ScanReceiptResponse } from './schemas';
import { findOwn } from './service';
import { EXPENSE_CATEGORIES, type ExpenseCategory, normalizeTnd, RECEIPT_MAX_BYTES } from './types';

/** What the model must return from a receipt's text. No length limits (strict JSON-schema mode): sanitized after. */
const receiptOutput = z.object({
  amount: z.number().nullable().describe('Total TTC en TND, ex: 125.5'),
  date: z.string().nullable().describe('Date de la dépense, AAAA-MM-JJ'),
  supplier: z.string().nullable().describe('Nom du magasin ou du fournisseur'),
  reference: z.string().nullable().describe('Numéro de facture ou de ticket'),
  category: z.enum(EXPENSE_CATEGORIES).nullable(),
});

/** Validate and normalize an extracted date string to a valid YYYY-MM-DD that is not in the future. */
function sanitizeDate(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  // Support both YYYY-MM-DD and DD/MM/YYYY
  let iso = trimmed;
  const frMatch = trimmed.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (frMatch) {
    const [, d, m, y] = frMatch;
    iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  if (!isRealDay(iso)) return null;
  const currentDay = dayString(today());
  if (iso > currentDay) return null; // spentOn cannot be in the future
  return iso;
}

/** Validate and normalize an amount in Dinars Tunisiens (positive, max 3 decimals). */
function sanitizeAmount(raw: unknown): number | null {
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw.replace(/\s/g, '').replace(',', '.')) : null;
  if (num === null || !Number.isFinite(num) || num <= 0 || num > 1_000_000_000) return null;
  return normalizeTnd(num);
}

/** Sanitize supplier or merchant name (trimmed, up to 120 chars). */
function sanitizeSupplier(raw?: string | null): string | null {
  if (!raw) return null;
  const clean = raw.trim().replace(/[\r\n\t]+/g, ' ').slice(0, 120);
  return clean.length >= 2 ? clean : null;
}

/** Sanitize invoice / receipt reference (trimmed, up to 60 chars). */
function sanitizeReference(raw?: string | null): string | null {
  if (!raw) return null;
  const clean = raw.trim().slice(0, 60);
  return clean.length >= 2 ? clean : null;
}

/** Map or infer one of the valid expense categories. */
function sanitizeCategory(raw?: string | null): ExpenseCategory | null {
  if (!raw) return null;
  const norm = raw.trim().toLowerCase();
  if ((EXPENSE_CATEGORIES as readonly string[]).includes(norm)) return norm as ExpenseCategory;
  if (/stand|emplacement|galerie|surface|centre commercial|mall|hypermarch/i.test(norm)) return 'espaces';
  if (/animateur|animatrice|promoteur|hotesse|hôte|prestation|salaire|vacation|cachet/i.test(norm)) return 'promoteurs';
  if (/transport|livraison|fret|carburant|gasoil|essence|kiosque|peage|autoroute/i.test(norm)) return 'logistique';
  if (/impression|flyer|depliant|bache|totem|kakemono|roll-up|rollup|comptoir|fourniture|papeterie|goodies/i.test(norm)) return 'materiel';
  return 'autre';
}

/** Rule-based extraction fallback for text-based PDF documents when AI models are unavailable. */
export function extractFromText(text: string): {
  amount: number | null;
  spentOn: string | null;
  supplier: string | null;
  reference: string | null;
  category: ExpenseCategory | null;
} {
  // 1. Find date
  let spentOn: string | null = null;
  const dateRegex = /\b(\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|\d{4}[/.-]\d{1,2}[/.-]\d{1,2})\b/g;
  let match: RegExpExecArray | null;
  while ((match = dateRegex.exec(text)) !== null) {
    const candidate = sanitizeDate(match[1]);
    if (candidate) {
      spentOn = candidate;
      break;
    }
  }

  // 2. Find amount
  let amount: number | null = null;
  // Priority 1: Explicit "Total TTC", "Net à payer", "Total à payer", "Montant TTC"
  const priorityTotalRegex = /(?:total\s*ttc|net\s*a\s*payer|total\s*a\s*payer|montant\s*ttc)[^\d\n]*(\d+(?:[.,]\d{1,3}))/i;
  const prioMatch = text.match(priorityTotalRegex);
  if (prioMatch) {
    amount = sanitizeAmount(prioMatch[1]);
  }

  // Priority 2: Generic "Total" or "Net" or "Montant" (excluding "Total HT")
  if (!amount) {
    const genericTotalRegex = /(?:total(?![\s*:]*ht)|net|montant)[^\d\n]*(\d+(?:[.,]\d{1,3}))/i;
    const genMatch = text.match(genericTotalRegex);
    if (genMatch) amount = sanitizeAmount(genMatch[1]);
  }

  // Priority 3: Explicit currency suffix DT / TND
  if (!amount) {
    const currencyRegex = /\b(\d+(?:[.,]\d{1,3}))\s*(?:dt|tnd|dinars?)\b/i;
    const currMatch = text.match(currencyRegex);
    if (currMatch) amount = sanitizeAmount(currMatch[1]);
  }

  // 3. Find invoice / ticket reference
  let reference: string | null = null;
  const refMatch = text.match(/\b(?:facture|ticket|reçu|ref|réf|pièce)\s*(?:n°|no|num|#|:)?\s*([A-Za-z0-9_-]{3,30})/i);
  if (refMatch) reference = sanitizeReference(refMatch[1]);

  // 4. Find supplier (examine first few lines)
  let supplier: string | null = null;
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  for (const line of lines.slice(0, 6)) {
    if (/^(facture|ticket|reçu|devis|bon de commande|date|page|client)/i.test(line)) continue;
    if (line.length >= 3 && line.length <= 80 && !/^\d+$/.test(line)) {
      supplier = sanitizeSupplier(line);
      break;
    }
  }

  // 5. Deduce category from full text
  const category = sanitizeCategory(text);

  return { amount, spentOn, supplier, reference, category };
}

/** The Campaigns AI model (src/lib/campaigns/ai.ts) reads a PDF receipt's text; every field is sanitized after. */
async function extractWithAi(rawText: string): Promise<{
  amount: number | null;
  date: string | null;
  supplier: string | null;
  reference: string | null;
  category: ExpenseCategory | null;
} | null> {
  if (!campaignAiEnabled() || rawText.trim().length < 20) return null;

  try {
    const { output } = await askCampaignAi({
      task: 'Receipt text reading',
      schema: receiptOutput,
      system:
        "Tu es un expert comptable en Tunisie. Tu reçois le texte brut d'un reçu ou d'une facture de dépense. " +
        'Extrais le total TTC, la date, le fournisseur, le numéro et la catégorie. Mets null pour ce qui ne figure pas dans le texte.',
      prompt: `Texte de la facture :\n\n${rawText.slice(0, 3500)}`,
      temperature: 0.1,
      timeoutMs: 15_000,
    });
    return {
      amount: sanitizeAmount(output.amount),
      date: sanitizeDate(output.date),
      supplier: sanitizeSupplier(output.supplier),
      reference: sanitizeReference(output.reference),
      category: sanitizeCategory(output.category),
    };
  } catch (err) {
    console.warn('AI text extraction fallback failed:', err instanceof Error ? err.name : 'unknown');
  }
  return null;
}

/**
 * Scan an uploaded receipt or invoice (JPEG, PNG, WebP or PDF, up to 5 MB):
 * 1. Primary: Gemini Vision API (reads images and PDFs natively).
 * 2. Secondary fallback (for PDF): unpdf text extraction + the Campaigns Gemini model (ai.ts).
 * 3. Tertiary fallback: regex/NLP rule-based extraction from PDF text.
 */
export async function scanReceipt(company: Principal, campaignId: string, file: File): Promise<ScanReceiptResponse> {
  // Campaign must belong to company and not be archived
  const campaign = await findOwn(company, campaignId);
  if (campaign.archivedAt) throw new HttpError(409, 'Campagne archivée : ses dépenses sont en lecture seule', 'CAMPAIGN_ARCHIVED');

  if (file.size > RECEIPT_MAX_BYTES) {
    throw new HttpError(413, 'Le justificatif dépasse 5 Mo', 'RECEIPT_TOO_LARGE');
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffType(bytes);
  if (!type) {
    throw new HttpError(415, 'Le justificatif doit être une image JPEG, PNG, WebP ou un PDF', 'RECEIPT_TYPE');
  }

  let amount: number | null = null;
  let spentOn: string | null = null;
  let supplier: string | null = null;
  let reference: string | null = null;
  let category: ExpenseCategory | null = null;
  let confidence: 'high' | 'medium' | 'low' = 'low';
  let source: 'gemini' | 'ai' | 'nlp' = 'gemini';

  // 1. Try Gemini Vision first (works on JPEG, PNG, WebP, and PDF)
  try {
    const res = await readReceiptGemini(Buffer.from(bytes), type);
    amount = sanitizeAmount(res.amount);
    spentOn = sanitizeDate(res.date);
    supplier = sanitizeSupplier(res.supplier);
    reference = sanitizeReference(res.reference);
    category = sanitizeCategory(res.category);
    confidence = 'high';
    source = 'gemini';
  } catch {
    // 2. If Gemini failed or is not configured, and file is a PDF, try PDF text extraction
    if (type === 'application/pdf') {
      try {
        const rawText = await pdfText(bytes);
        if (rawText.trim().length >= 20) {
          const aiRes = await extractWithAi(rawText);
          if (aiRes && (aiRes.amount || aiRes.supplier)) {
            amount = aiRes.amount;
            spentOn = aiRes.date;
            supplier = aiRes.supplier;
            reference = aiRes.reference;
            category = aiRes.category;
            confidence = 'medium';
            source = 'ai';
          } else {
            // 3. Fallback: rule-based text extraction
            const nlpRes = extractFromText(rawText);
            amount = nlpRes.amount;
            spentOn = nlpRes.spentOn;
            supplier = nlpRes.supplier;
            reference = nlpRes.reference;
            category = nlpRes.category;
            confidence = 'low';
            source = 'nlp';
          }
        }
      } catch (pdfErr) {
        console.warn('PDF extraction failed:', pdfErr instanceof Error ? pdfErr.name : 'unknown');
      }
    }
  }

  audit('campaign.receipt_scanned', {
    actorId: company.id,
    campaignId,
    source,
    confidence,
    hasAmount: Boolean(amount),
    hasSupplier: Boolean(supplier),
  });

  return {
    amount,
    spentOn,
    supplier,
    reference,
    category,
    confidence,
  };
}
