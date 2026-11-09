import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import { fitText, makeWinAnsiSafe, wrapText } from '@/lib/pdf/text';

/**
 * The end-of-campaign report as a PDF (pdf-lib, standard fonts, A4), from data already computed and labelled in French
 * by campaign-report.ts. Pure: no database, so it is unit-tested on its own.
 */

export interface CampaignReportData {
  campaign: { name: string; client: string; type: string; objective: string | null; period: string; status: string };
  generatedDate: string;
  budget: { planned: number; spent: number; remaining: number; percent: number };
  categories: { name: string; allocated: number | null; spent: number }[];
  stands: { name: string; place: string; period: string; price: number | null }[];
  standsRequested: number;
  standsRefused: number;
  invoices: { count: number; amount: number; paid: number; remaining: number; overdue: number };
  results: { units: number; contacts: number; samples: number; days: number } | null;
  /** The field results are sample data until the team module reports real ones. */
  resultsAreSample: boolean;
  roi: { returns: number | null; roiPercent: number | null; costPerSale: number | null; costPerContact: number | null } | null;
  expenses: { count: number; withReceipt: number };
  summary: { text: string; strengths: string[]; improvements: string[]; model: string } | null;
}

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 45;
const CONTENT_WIDTH = A4.width - 2 * MARGIN;
const ROW_HEIGHT = 18;
const INK = rgb(0.08, 0.12, 0.11);
const MUTED = rgb(0.42, 0.46, 0.45);
const PRIMARY = rgb(0.12, 0.35, 0.55);
const SUCCESS = rgb(0.1, 0.55, 0.3);
const WARNING = rgb(0.85, 0.5, 0.1);
const DANGER = rgb(0.8, 0.2, 0.2);
const CARD_BG = rgb(0.95, 0.96, 0.97);
const HEADER_BG = rgb(0.9, 0.92, 0.94);
const RULE = rgb(0.88, 0.88, 0.88);

const tnd = (n: number) => `${n.toFixed(3)} TND`;
const pct = (n: number) => `${n.toFixed(1)} %`;
const orDash = (n: number | null, f: (n: number) => string) => (n === null ? '-' : f(n));

type Column = { label: string; x: number; width: number; align?: 'left' | 'right' };
type Cell = { text: string; color?: RGB; bold?: boolean };

export async function buildCampaignReportPdf(d: CampaignReportData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Bilan de campagne - ${d.campaign.name}`);
  doc.setCreator('ThirdEye PWA');

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const safe = makeWinAnsiSafe(regular);

  let page: PDFPage = doc.addPage([A4.width, A4.height]);
  let y = A4.height - MARGIN;

  const put = (raw: string, x: number, atY: number, o: { size?: number; font?: PDFFont; color?: RGB; maxWidth?: number; align?: 'left' | 'right' } = {}) => {
    const font = o.font ?? regular;
    const size = o.size ?? 9;
    let text = safe(raw);
    if (o.maxWidth) text = fitText(text, font, size, o.maxWidth);
    const drawX = o.align === 'right' && o.maxWidth ? x + o.maxWidth - font.widthOfTextAtSize(text, size) : x;
    page.drawText(text, { x: drawX, y: atY, size, font, color: o.color ?? INK });
  };

  const ensureSpace = (needed: number): boolean => {
    if (y - needed >= MARGIN + 30) return false;
    page = doc.addPage([A4.width, A4.height]);
    y = A4.height - MARGIN;
    put(`Bilan - ${d.campaign.name} (suite)`, MARGIN, y, { size: 9, color: MUTED, maxWidth: CONTENT_WIDTH });
    y -= 25;
    return true;
  };

  const sectionTitle = (title: string) => {
    ensureSpace(ROW_HEIGHT * 4);
    put(title, MARGIN, y, { size: 12, font: bold, maxWidth: CONTENT_WIDTH });
    y -= 16;
  };

  /** A paragraph wrapped to the content width, optionally as a bullet. */
  const paragraph = (text: string, o: { bullet?: boolean; color?: RGB } = {}) => {
    const indent = o.bullet ? 12 : 0;
    const lines = wrapText(safe(text), regular, 9.5, CONTENT_WIDTH - indent - 8);
    lines.forEach((line, i) => {
      ensureSpace(14);
      if (o.bullet && i === 0) put('-', MARGIN + 2, y - 10, { size: 9.5, color: MUTED });
      put(line, MARGIN + indent, y - 10, { size: 9.5, color: o.color });
      y -= 13;
    });
    y -= 3;
  };

  const tableHeader = (cols: Column[]) => {
    page.drawRectangle({ x: MARGIN, y: y - ROW_HEIGHT, width: CONTENT_WIDTH, height: ROW_HEIGHT, color: HEADER_BG });
    for (const c of cols) put(c.label, MARGIN + c.x, y - 13, { size: 8, font: bold, maxWidth: c.width, align: c.align });
    y -= ROW_HEIGHT + 4;
  };

  const table = (cols: Column[], rows: Cell[][], emptyText: string) => {
    tableHeader(cols);
    if (rows.length === 0) {
      put(emptyText, MARGIN + 8, y - 10, { color: MUTED });
      y -= 20;
      return;
    }
    for (const row of rows) {
      if (ensureSpace(ROW_HEIGHT)) tableHeader(cols);
      row.forEach((cell, i) => {
        const c = cols[i];
        put(cell.text, MARGIN + c.x, y - 10, { font: cell.bold ? bold : regular, color: cell.color, maxWidth: c.width, align: c.align });
      });
      page.drawLine({ start: { x: MARGIN, y: y - 14 }, end: { x: MARGIN + CONTENT_WIDTH, y: y - 14 }, thickness: 0.5, color: RULE });
      y -= ROW_HEIGHT;
    }
  };

  /** A row of small cards: label above, value below. */
  const cards = (items: { label: string; value: string; color?: RGB }[]) => {
    const gap = 10;
    const w = (CONTENT_WIDTH - gap * (items.length - 1)) / items.length;
    ensureSpace(60);
    items.forEach((k, i) => {
      const x = MARGIN + i * (w + gap);
      page.drawRectangle({ x, y: y - 50, width: w, height: 50, color: CARD_BG });
      put(k.label, x + 10, y - 18, { color: MUTED, maxWidth: w - 20 });
      put(k.value, x + 10, y - 38, { size: 11, font: bold, color: k.color ?? INK, maxWidth: w - 20 });
    });
    y -= 70;
  };

  // Header
  page.drawRectangle({ x: MARGIN, y: y - 62, width: CONTENT_WIDTH, height: 62, color: PRIMARY });
  put('BILAN DE CAMPAGNE', MARGIN + 16, y - 20, { size: 9, font: bold, color: rgb(0.85, 0.9, 0.95) });
  put(d.campaign.name, MARGIN + 16, y - 38, { size: 15, font: bold, color: rgb(1, 1, 1), maxWidth: CONTENT_WIDTH - 32 });
  put(`${d.campaign.client}  |  ${d.campaign.type}  |  ${d.campaign.period}  |  ${d.campaign.status}`, MARGIN + 16, y - 53, {
    size: 8,
    color: rgb(0.9, 0.93, 0.96),
    maxWidth: CONTENT_WIDTH - 32,
  });
  y -= 76;
  if (d.campaign.objective) {
    put(`Objectif : ${d.campaign.objective}`, MARGIN, y, { size: 10, maxWidth: CONTENT_WIDTH });
    y -= 18;
  }

  // 1. Budget
  sectionTitle('1. Budget prévu et dépensé');
  const over = d.budget.remaining < 0;
  cards([
    { label: 'Budget prévu', value: tnd(d.budget.planned), color: PRIMARY },
    { label: 'Dépensé', value: tnd(d.budget.spent) },
    { label: over ? 'Dépassement' : 'Restant', value: tnd(Math.abs(d.budget.remaining)), color: over ? DANGER : SUCCESS },
    { label: 'Consommé', value: pct(d.budget.percent), color: d.budget.percent > 100 ? DANGER : d.budget.percent >= 80 ? WARNING : INK },
  ]);
  table(
    [
      { label: 'Catégorie', x: 8, width: 200 },
      { label: 'Prévu', x: 215, width: 130, align: 'right' },
      { label: 'Dépensé', x: 355, width: 140, align: 'right' },
    ],
    d.categories.map((r) => [
      { text: r.name },
      { text: orDash(r.allocated, tnd), color: r.allocated === null ? MUTED : INK },
      { text: tnd(r.spent), bold: true, color: r.allocated !== null && r.spent > r.allocated ? DANGER : INK },
    ]),
    'Aucune dépense enregistrée.',
  );
  put(`${d.expenses.count} dépense(s), dont ${d.expenses.withReceipt} avec justificatif.`, MARGIN + 8, y - 6, { size: 8, color: MUTED, maxWidth: CONTENT_WIDTH });
  y -= 24;

  // 2. Stands
  sectionTitle('2. Stands');
  put(`${d.stands.length} réservé(s) sur ${d.standsRequested} demandé(s), ${d.standsRefused} refusé(s).`, MARGIN, y, { color: MUTED, maxWidth: CONTENT_WIDTH });
  y -= 12;
  table(
    [
      { label: 'Stand', x: 8, width: 140 },
      { label: 'Lieu', x: 152, width: 150 },
      { label: 'Période', x: 306, width: 100 },
      { label: 'Prix', x: 410, width: 85, align: 'right' },
    ],
    d.stands.map((s) => [{ text: s.name }, { text: s.place, color: MUTED }, { text: s.period, color: MUTED }, { text: orDash(s.price, tnd) }]),
    'Aucun stand réservé.',
  );
  y -= 12;

  // 3. Invoices
  sectionTitle('3. Factures et paiements');
  cards([
    { label: 'Facturé', value: tnd(d.invoices.amount) },
    { label: 'Payé', value: tnd(d.invoices.paid), color: SUCCESS },
    { label: 'Reste à payer', value: tnd(d.invoices.remaining), color: d.invoices.remaining > 0 ? WARNING : INK },
    { label: 'En retard', value: String(d.invoices.overdue), color: d.invoices.overdue > 0 ? DANGER : INK },
  ]);

  // 4. Field results
  sectionTitle('4. Résultats terrain');
  if (!d.results) {
    paragraph('Pas encore de résultats remontés par les promoteurs.', { color: MUTED });
  } else {
    if (d.resultsAreSample) paragraph('Données d’exemple : les rapports des promoteurs ne sont pas encore reliés aux campagnes.', { color: WARNING });
    cards([
      { label: 'Unités vendues', value: String(d.results.units) },
      { label: 'Clients abordés', value: String(d.results.contacts) },
      { label: 'Échantillons', value: String(d.results.samples) },
      { label: 'ROI', value: orDash(d.roi?.roiPercent ?? null, pct), color: (d.roi?.roiPercent ?? 0) < 0 ? DANGER : SUCCESS },
    ]);
    const r = d.roi;
    const costs = [
      r && r.costPerSale !== null ? `Coût par vente : ${tnd(r.costPerSale)}` : null,
      r && r.costPerContact !== null ? `Coût par client abordé : ${tnd(r.costPerContact)}` : null,
      r && r.returns !== null ? `Retour estimé : ${tnd(r.returns)}` : null,
    ].filter((x): x is string => x !== null);
    if (costs.length) paragraph(costs.join('   |   '), { color: MUTED });
  }
  y -= 6;

  // 5. AI summary
  if (d.summary) {
    sectionTitle('5. Synthèse');
    paragraph(d.summary.text);
    if (d.summary.strengths.length) {
      put('Ce qui a bien marché', MARGIN, y - 8, { size: 10, font: bold, color: SUCCESS });
      y -= 16;
      d.summary.strengths.forEach((s) => paragraph(s, { bullet: true }));
    }
    if (d.summary.improvements.length) {
      put('À améliorer la prochaine fois', MARGIN, y - 8, { size: 10, font: bold, color: WARNING });
      y -= 16;
      d.summary.improvements.forEach((s) => paragraph(s, { bullet: true }));
    }
    paragraph(`Synthèse rédigée par une IA (${d.summary.model}) à partir des seuls chiffres ci-dessus. À relire avant diffusion.`, { color: MUTED });
  }

  // Footer and page numbers
  ensureSpace(30);
  y -= 10;
  put(`Document généré par ThirdEye le ${d.generatedDate}. Montants en dinars tunisiens (TND), TTC.`, MARGIN, y, { size: 8, color: MUTED, maxWidth: CONTENT_WIDTH });
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const label = `Page ${i + 1} / ${pages.length}`;
    p.drawText(label, { x: A4.width - MARGIN - regular.widthOfTextAtSize(label, 8), y: MARGIN - 20, size: 8, font: regular, color: MUTED });
  });

  return doc.save();
}
