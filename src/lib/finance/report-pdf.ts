import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import type { BudgetAllocationView, FinanceSummaryView, TransactionView } from './types';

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

export interface FinancialReportData {
  companyName: string;
  generatedDate: string;
  /** Human label of the reporting window, e.g. "du 01/01/2026 au 31/03/2026". Omitted = all time. */
  periodLabel?: string;
  summary: FinanceSummaryView;
  allocations: BudgetAllocationView[];
  /** Full journal of the period; falls back to `summary.recentTransactions`. */
  transactions?: TransactionView[];
  /** True when `transactions` was capped. */
  transactionsTruncated?: boolean;
}

const ALLOCATION_TYPE_LABELS: Record<BudgetAllocationView['type'], string> = {
  region: 'Région',
  team: 'Équipe',
  campaign: 'Campagne',
  category: 'Catégorie',
  general: 'Général',
};

const ALLOCATION_STATUS_LABELS: Record<BudgetAllocationView['status'], string> = {
  active: 'Active',
  closed: 'Clôturée',
  exceeded: 'Dépassée',
};

/**
 * The standard Helvetica font only encodes WinAnsi (Latin-1 and a few extras): any other character (Arabic, emoji,
 * "ő"...) makes pdf-lib throw and the whole export fail. Keep what the font can draw, strip accents it cannot draw
 * ("ő" -> "o"), and replace the rest with "?". Full Arabic rendering needs an embedded Unicode font (fontkit).
 */
export function makeWinAnsiSafe(font: PDFFont): (raw: string) => string {
  const supported = new Set(font.getCharacterSet());
  const ok = (s: string) => [...s].every((c) => supported.has(c.codePointAt(0)!));
  return (raw: string) => {
    let out = '';
    for (const ch of raw.replace(/\s+/g, ' ')) {
      if (supported.has(ch.codePointAt(0)!)) {
        out += ch;
        continue;
      }
      const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
      out += base && ok(base) ? base : '?';
    }
    return out;
  };
}

/** Cuts `text` with "..." so it fits in `maxWidth` points. */
export function fitText(text: string, font: PDFFont, size: number, maxWidth: number): string {
  if (font.widthOfTextAtSize(text, size) <= maxWidth) return text;
  const ellipsis = '...';
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (font.widthOfTextAtSize(text.slice(0, mid) + ellipsis, size) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo).trimEnd() + ellipsis;
}

const tnd = (n: number) => n.toFixed(3);
const pct = (n: number) => (Number.isFinite(n) ? `${n.toFixed(1)}%` : '-');
const pctColor = (n: number) => (n >= 90 ? DANGER : n >= 80 ? WARNING : SUCCESS);
/** "2026-03-31T..." -> "31/03/26" */
const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;

interface Column {
  label: string;
  /** Offset from the left margin. */
  x: number;
  width: number;
  align?: 'left' | 'right';
}

interface Cell {
  text: string;
  color?: RGB;
  bold?: boolean;
}

export async function buildFinancialReportPdf(data: FinancialReportData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle('Rapport Financier - ThirdEye');
  doc.setCreator('ThirdEye PWA');

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const safe = makeWinAnsiSafe(regular); // Helvetica and Helvetica-Bold share the same character set

  let page: PDFPage = doc.addPage([A4.width, A4.height]);
  let y = A4.height - MARGIN;

  /** Draws one line of text, made encodable and cut to `maxWidth` (right-aligned inside it if asked). */
  const put = (
    raw: string,
    x: number,
    atY: number,
    opts: { size?: number; font?: PDFFont; color?: RGB; maxWidth?: number; align?: 'left' | 'right' } = {},
  ) => {
    const font = opts.font ?? regular;
    const size = opts.size ?? 9;
    let text = safe(raw);
    if (opts.maxWidth) text = fitText(text, font, size, opts.maxWidth);
    const drawX = opts.align === 'right' && opts.maxWidth ? x + opts.maxWidth - font.widthOfTextAtSize(text, size) : x;
    page.drawText(text, { x: drawX, y: atY, size, font, color: opts.color ?? INK });
  };

  /** Starts a new page when `needed` points don't fit; returns true if it did. */
  const ensureSpace = (needed: number): boolean => {
    if (y - needed >= MARGIN + 30) return false;
    page = doc.addPage([A4.width, A4.height]);
    y = A4.height - MARGIN;
    put('ThirdEye - Rapport Financier (suite)', MARGIN, y, { size: 9, color: MUTED });
    y -= 25;
    return true;
  };

  const sectionTitle = (title: string) => {
    ensureSpace(ROW_HEIGHT * 4); // never leave a title alone at the bottom of a page
    put(title, MARGIN, y, { size: 12, font: bold, maxWidth: CONTENT_WIDTH });
    y -= 16;
  };

  const tableHeader = (cols: Column[]) => {
    page.drawRectangle({ x: MARGIN, y: y - ROW_HEIGHT, width: CONTENT_WIDTH, height: ROW_HEIGHT, color: HEADER_BG });
    for (const c of cols) {
      put(c.label, MARGIN + c.x, y - 13, { size: 8, font: bold, maxWidth: c.width, align: c.align });
    }
    y -= ROW_HEIGHT + 4;
  };

  /** A table whose header is repeated on every page it spans. */
  const table = (cols: Column[], rows: Cell[][], emptyText: string, size = 9) => {
    tableHeader(cols);
    if (rows.length === 0) {
      put(emptyText, MARGIN + 8, y - 10, { size: 9, color: MUTED });
      y -= 20;
      return;
    }
    for (const row of rows) {
      if (ensureSpace(ROW_HEIGHT)) tableHeader(cols);
      row.forEach((cell, i) => {
        const c = cols[i];
        put(cell.text, MARGIN + c.x, y - 10, {
          size,
          font: cell.bold ? bold : regular,
          color: cell.color ?? INK,
          maxWidth: c.width,
          align: c.align,
        });
      });
      page.drawLine({ start: { x: MARGIN, y: y - 14 }, end: { x: MARGIN + CONTENT_WIDTH, y: y - 14 }, thickness: 0.5, color: RULE });
      y -= ROW_HEIGHT;
    }
  };

  // 1. Header banner
  page.drawRectangle({ x: MARGIN, y: y - 55, width: CONTENT_WIDTH, height: 55, color: PRIMARY });
  put('THIRDEYE - RAPPORT FINANCIER & BUDGET', MARGIN + 16, y - 24, { size: 15, font: bold, color: rgb(1, 1, 1), maxWidth: CONTENT_WIDTH - 32 });
  const period = data.periodLabel ? `Période : ${data.periodLabel}` : 'Période : depuis le début';
  put(
    `Entreprise : ${data.companyName}  |  ${period}  |  Édité le ${data.generatedDate}  |  TND`,
    MARGIN + 16,
    y - 42,
    { size: 8, color: rgb(0.9, 0.93, 0.96), maxWidth: CONTENT_WIDTH - 32 },
  );
  y -= 75;

  // 2. KPI cards
  const cardWidth = (CONTENT_WIDTH - 30) / 4;
  const cardHeight = 50;
  const s = data.summary;
  const kpis = [
    { label: 'Budget Alloué', value: `${tnd(s.totalAllocated)} TND`, color: PRIMARY },
    { label: 'Dépenses Totales', value: `${tnd(s.totalExpenses)} TND`, color: DANGER },
    { label: 'Recettes / Entrées', value: `${tnd(s.totalIncome)} TND`, color: SUCCESS },
    { label: 'Consommation', value: pct(s.globalConsumptionPercent), color: s.globalConsumptionPercent > 90 ? DANGER : PRIMARY },
  ];
  kpis.forEach((kpi, i) => {
    const cardX = MARGIN + i * (cardWidth + 10);
    page.drawRectangle({ x: cardX, y: y - cardHeight, width: cardWidth, height: cardHeight, color: CARD_BG });
    put(kpi.label, cardX + 10, y - 18, { size: 9, color: MUTED, maxWidth: cardWidth - 20 });
    put(kpi.value, cardX + 10, y - 38, { size: 11, font: bold, color: kpi.color, maxWidth: cardWidth - 20 });
  });
  y -= cardHeight + 25;

  const budgetCols = (first: string): Column[] => [
    { label: first, x: 8, width: 160 },
    { label: 'Alloué (TND)', x: 175, width: 90, align: 'right' },
    { label: 'Dépensé (TND)', x: 270, width: 90, align: 'right' },
    { label: 'Solde (TND)', x: 365, width: 80, align: 'right' },
    { label: 'Taux', x: 450, width: 50, align: 'right' },
  ];
  const budgetRow = (name: string, r: { allocated: number; spent: number; remaining: number; percent: number }): Cell[] => [
    { text: name },
    { text: tnd(r.allocated) },
    { text: tnd(r.spent) },
    { text: tnd(r.remaining), color: r.remaining < 0 ? DANGER : INK },
    { text: pct(r.percent), bold: true, color: pctColor(r.percent) },
  ];

  // 3. Regions
  sectionTitle('1. Répartition et Suivi Budgétaire par Région');
  table(budgetCols('Zone Géographique'), s.regions.map((r) => budgetRow(r.region, r)), 'Aucune allocation régionale enregistrée.');
  y -= 15;

  // 4. Teams
  sectionTitle('2. Enveloppes Budgétaires par Équipe');
  table(budgetCols("Nom de l'équipe"), s.teams.map((t) => budgetRow(t.teamName, t)), "Aucune enveloppe d'équipe enregistrée.");
  y -= 15;

  // 5. Allocations
  sectionTitle('3. Détail des Allocations Budgétaires');
  table(
    [
      { label: 'Allocation', x: 8, width: 112 },
      { label: 'Type', x: 124, width: 46 },
      { label: 'Période', x: 174, width: 86 },
      { label: 'Alloué', x: 262, width: 62, align: 'right' },
      { label: 'Dépensé', x: 328, width: 62, align: 'right' },
      { label: 'Taux', x: 394, width: 40, align: 'right' },
      { label: 'Statut', x: 442, width: 60 },
    ],
    data.allocations.map((a) => {
      const target = a.region ?? a.teamName;
      return [
        { text: target ? `${a.name} (${target})` : a.name },
        { text: ALLOCATION_TYPE_LABELS[a.type] ?? a.type, color: MUTED },
        { text: `${shortDate(a.startDate)} - ${shortDate(a.endDate)}`, color: MUTED },
        { text: tnd(a.allocatedAmount) },
        { text: tnd(a.spentAmount) },
        { text: pct(a.consumptionPercent), bold: true, color: pctColor(a.consumptionPercent) },
        { text: ALLOCATION_STATUS_LABELS[a.status] ?? a.status, color: a.status === 'exceeded' ? DANGER : MUTED },
      ];
    }),
    'Aucune allocation sur la période.',
    8,
  );
  y -= 15;

  // 6. Categories
  sectionTitle('4. Dépenses par Catégorie');
  table(
    [
      { label: 'Catégorie', x: 8, width: 230 },
      { label: 'Montant Dépensé (TND)', x: 250, width: 130, align: 'right' },
      { label: 'Part des dépenses', x: 400, width: 100, align: 'right' },
    ],
    s.categories.map((c) => [
      { text: c.categoryName },
      { text: tnd(c.totalSpent) },
      { text: pct(c.percentageOfTotal), bold: true, color: PRIMARY },
    ]),
    'Aucune dépense enregistrée par catégorie.',
  );
  y -= 15;

  // 7. Journal
  const journal = data.transactions ?? s.recentTransactions;
  sectionTitle(data.transactions ? '5. Journal des Transactions' : '5. Dernières Transactions');
  table(
    [
      { label: 'Date', x: 8, width: 55 },
      { label: 'Libellé / Référence', x: 66, width: 150 },
      { label: 'Catégorie', x: 220, width: 90 },
      { label: 'Montant (TND)', x: 314, width: 90, align: 'right' },
      { label: 'Justificatif', x: 420, width: 82 },
    ],
    journal.map((t) => [
      { text: shortDate(t.date), color: MUTED },
      { text: t.reference ? `${t.label} (${t.reference})` : t.label },
      { text: t.categoryName || t.category, color: MUTED },
      { text: `${t.type === 'income' ? '+ ' : '- '}${tnd(t.amount)}`, bold: true, color: t.type === 'income' ? SUCCESS : DANGER },
      { text: t.receipt ? 'Oui (reçu joint)' : 'Non', color: t.receipt ? SUCCESS : MUTED },
    ]),
    'Aucune transaction enregistrée.',
    8,
  );
  if (data.transactionsTruncated) {
    ensureSpace(20);
    put(`Journal limité aux ${journal.length} transactions les plus récentes de la période.`, MARGIN + 8, y - 10, { size: 8, color: WARNING });
    y -= 20;
  }

  // Footer + page numbers
  ensureSpace(40);
  y -= 20;
  put('Document généré automatiquement par la plateforme ThirdEye. Fait foi de synthèse financière.', MARGIN, y, {
    size: 8,
    color: MUTED,
    maxWidth: CONTENT_WIDTH,
  });

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const label = `Page ${i + 1} / ${pages.length}`;
    p.drawText(label, { x: A4.width - MARGIN - regular.widthOfTextAtSize(label, 8), y: MARGIN - 20, size: 8, font: regular, color: MUTED });
  });

  return doc.save();
}
