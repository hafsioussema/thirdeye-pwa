import { PDFDocument, rgb, StandardFonts, type PDFFont } from 'pdf-lib';
import type { FinanceSummaryView } from './types';
import type { BudgetAllocationView } from './types';

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 45;
const INK = rgb(0.08, 0.12, 0.11);
const MUTED = rgb(0.42, 0.46, 0.45);
const PRIMARY = rgb(0.12, 0.35, 0.55);
const SUCCESS = rgb(0.1, 0.55, 0.3);
const DANGER = rgb(0.8, 0.2, 0.2);
const CARD_BG = rgb(0.95, 0.96, 0.97);

export interface FinancialReportData {
  companyName: string;
  generatedDate: string;
  summary: FinanceSummaryView;
  allocations: BudgetAllocationView[];
}

export async function buildFinancialReportPdf(data: FinancialReportData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle('Rapport Financier - ThirdEye');
  doc.setCreator('ThirdEye PWA');

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let page = doc.addPage([A4.width, A4.height]);
  let y = A4.height - MARGIN;
  const contentWidth = A4.width - 2 * MARGIN;

  const checkPageBreak = (neededHeight: number) => {
    if (y - neededHeight < MARGIN + 30) {
      page = doc.addPage([A4.width, A4.height]);
      y = A4.height - MARGIN;
      // Small continuation header
      page.drawText('ThirdEye - Rapport Financier (suite)', {
        x: MARGIN,
        y: y,
        size: 9,
        font: regular,
        color: MUTED,
      });
      y -= 25;
    }
  };

  // 1. Header Banner
  page.drawRectangle({
    x: MARGIN,
    y: y - 55,
    width: contentWidth,
    height: 55,
    color: PRIMARY,
  });

  page.drawText('THIRDEYE - RAPPORT FINANCIER & BUDGET', {
    x: MARGIN + 16,
    y: y - 24,
    size: 15,
    font: bold,
    color: rgb(1, 1, 1),
  });

  page.drawText(`Entreprise : ${data.companyName}  |  Date : ${data.generatedDate}  |  Monnaie : TND (Dinar Tunisien)`, {
    x: MARGIN + 16,
    y: y - 42,
    size: 9,
    font: regular,
    color: rgb(0.9, 0.93, 0.96),
  });

  y -= 75;

  // 2. KPI Cards (4 columns)
  const cardWidth = (contentWidth - 30) / 4;
  const cardHeight = 50;

  const kpis = [
    { label: 'Budget Alloué', value: `${data.summary.totalAllocated.toFixed(3)} TND`, color: PRIMARY },
    { label: 'Dépenses Totales', value: `${data.summary.totalExpenses.toFixed(3)} TND`, color: DANGER },
    { label: 'Recettes / Entrées', value: `${data.summary.totalIncome.toFixed(3)} TND`, color: SUCCESS },
    {
      label: 'Consommation',
      value: `${data.summary.globalConsumptionPercent.toFixed(1)}%`,
      color: data.summary.globalConsumptionPercent > 90 ? DANGER : PRIMARY,
    },
  ];

  for (let i = 0; i < kpis.length; i++) {
    const kpi = kpis[i];
    const cardX = MARGIN + i * (cardWidth + 10);

    page.drawRectangle({
      x: cardX,
      y: y - cardHeight,
      width: cardWidth,
      height: cardHeight,
      color: CARD_BG,
    });

    page.drawText(kpi.label, {
      x: cardX + 10,
      y: y - 18,
      size: 9,
      font: regular,
      color: MUTED,
    });

    page.drawText(kpi.value, {
      x: cardX + 10,
      y: y - 38,
      size: 11,
      font: bold,
      color: kpi.color,
    });
  }

  y -= cardHeight + 25;

  // 3. Section: Budget par Région
  checkPageBreak(90);
  page.drawText('1. Répartition et Suivi Budgétaire par Région', {
    x: MARGIN,
    y,
    size: 12,
    font: bold,
    color: INK,
  });
  y -= 16;

  // Table header for Regions
  const renderTableHeader = (headers: { label: string; x: number; width?: number }[]) => {
    page.drawRectangle({
      x: MARGIN,
      y: y - 18,
      width: contentWidth,
      height: 18,
      color: rgb(0.9, 0.92, 0.94),
    });
    for (const h of headers) {
      page.drawText(h.label, {
        x: h.x,
        y: y - 13,
        size: 9,
        font: bold,
        color: INK,
      });
    }
    y -= 22;
  };

  const regionCols = [
    { label: 'Zone Géographique', x: MARGIN + 8 },
    { label: 'Alloué (TND)', x: MARGIN + 180 },
    { label: 'Dépensé (TND)', x: MARGIN + 280 },
    { label: 'Solde (TND)', x: MARGIN + 380 },
    { label: 'Taux (%)', x: MARGIN + 450 },
  ];
  renderTableHeader(regionCols);

  if (data.summary.regions.length === 0) {
    page.drawText('Aucune allocation régionale enregistrée.', { x: MARGIN + 8, y: y - 10, size: 9, font: regular, color: MUTED });
    y -= 20;
  } else {
    for (const reg of data.summary.regions) {
      checkPageBreak(20);
      page.drawText(reg.region, { x: MARGIN + 8, y: y - 10, size: 9, font: regular, color: INK });
      page.drawText(`${reg.allocated.toFixed(3)}`, { x: MARGIN + 180, y: y - 10, size: 9, font: regular, color: INK });
      page.drawText(`${reg.spent.toFixed(3)}`, { x: MARGIN + 280, y: y - 10, size: 9, font: regular, color: INK });
      page.drawText(`${reg.remaining.toFixed(3)}`, {
        x: MARGIN + 380,
        y: y - 10,
        size: 9,
        font: regular,
        color: reg.remaining < 0 ? DANGER : INK,
      });
      page.drawText(`${reg.percent.toFixed(1)}%`, {
        x: MARGIN + 450,
        y: y - 10,
        size: 9,
        font: bold,
        color: reg.percent >= 90 ? DANGER : reg.percent >= 80 ? rgb(0.85, 0.5, 0.1) : SUCCESS,
      });

      // Row separator line
      page.drawLine({
        start: { x: MARGIN, y: y - 14 },
        end: { x: MARGIN + contentWidth, y: y - 14 },
        thickness: 0.5,
        color: rgb(0.88, 0.88, 0.88),
      });
      y -= 18;
    }
  }

  y -= 15;

  // 4. Section: Budget par Équipe
  checkPageBreak(90);
  page.drawText('2. Enveloppes Budgétaires par Équipe', {
    x: MARGIN,
    y,
    size: 12,
    font: bold,
    color: INK,
  });
  y -= 16;

  const teamCols = [
    { label: 'Nom de l\'équipe', x: MARGIN + 8 },
    { label: 'Alloué (TND)', x: MARGIN + 180 },
    { label: 'Dépensé (TND)', x: MARGIN + 280 },
    { label: 'Solde (TND)', x: MARGIN + 380 },
    { label: 'Taux (%)', x: MARGIN + 450 },
  ];
  renderTableHeader(teamCols);

  if (data.summary.teams.length === 0) {
    page.drawText('Aucune enveloppe d\'équipe enregistrée.', { x: MARGIN + 8, y: y - 10, size: 9, font: regular, color: MUTED });
    y -= 20;
  } else {
    for (const team of data.summary.teams) {
      checkPageBreak(20);
      page.drawText(team.teamName, { x: MARGIN + 8, y: y - 10, size: 9, font: regular, color: INK });
      page.drawText(`${team.allocated.toFixed(3)}`, { x: MARGIN + 180, y: y - 10, size: 9, font: regular, color: INK });
      page.drawText(`${team.spent.toFixed(3)}`, { x: MARGIN + 280, y: y - 10, size: 9, font: regular, color: INK });
      page.drawText(`${team.remaining.toFixed(3)}`, {
        x: MARGIN + 380,
        y: y - 10,
        size: 9,
        font: regular,
        color: team.remaining < 0 ? DANGER : INK,
      });
      page.drawText(`${team.percent.toFixed(1)}%`, {
        x: MARGIN + 450,
        y: y - 10,
        size: 9,
        font: bold,
        color: team.percent >= 90 ? DANGER : team.percent >= 80 ? rgb(0.85, 0.5, 0.1) : SUCCESS,
      });

      page.drawLine({
        start: { x: MARGIN, y: y - 14 },
        end: { x: MARGIN + contentWidth, y: y - 14 },
        thickness: 0.5,
        color: rgb(0.88, 0.88, 0.88),
      });
      y -= 18;
    }
  }

  y -= 15;

  // 5. Section: Dépenses par Catégorie
  checkPageBreak(90);
  page.drawText('3. Dépenses par Catégorie', {
    x: MARGIN,
    y,
    size: 12,
    font: bold,
    color: INK,
  });
  y -= 16;

  const catCols = [
    { label: 'Catégorie', x: MARGIN + 8 },
    { label: 'Montant Dépensé (TND)', x: MARGIN + 250 },
    { label: 'Part du Budget (%)', x: MARGIN + 420 },
  ];
  renderTableHeader(catCols);

  if (data.summary.categories.length === 0) {
    page.drawText('Aucune dépense enregistrée par catégorie.', { x: MARGIN + 8, y: y - 10, size: 9, font: regular, color: MUTED });
    y -= 20;
  } else {
    for (const cat of data.summary.categories) {
      checkPageBreak(20);
      page.drawText(cat.categoryName, { x: MARGIN + 8, y: y - 10, size: 9, font: regular, color: INK });
      page.drawText(`${cat.totalSpent.toFixed(3)} TND`, { x: MARGIN + 250, y: y - 10, size: 9, font: regular, color: INK });
      page.drawText(`${cat.percentageOfTotal.toFixed(1)}%`, { x: MARGIN + 420, y: y - 10, size: 9, font: bold, color: PRIMARY });

      page.drawLine({
        start: { x: MARGIN, y: y - 14 },
        end: { x: MARGIN + contentWidth, y: y - 14 },
        thickness: 0.5,
        color: rgb(0.88, 0.88, 0.88),
      });
      y -= 18;
    }
  }

  y -= 15;

  // 6. Section: Dernières Transactions & Justificatifs
  checkPageBreak(100);
  page.drawText('4. Journal des Dernières Transactions (avec Justificatifs)', {
    x: MARGIN,
    y,
    size: 12,
    font: bold,
    color: INK,
  });
  y -= 16;

  const trxCols = [
    { label: 'Date', x: MARGIN + 8 },
    { label: 'Libellé / Référence', x: MARGIN + 85 },
    { label: 'Catégorie', x: MARGIN + 260 },
    { label: 'Montant (TND)', x: MARGIN + 370 },
    { label: 'Justificatif', x: MARGIN + 450 },
  ];
  renderTableHeader(trxCols);

  if (data.summary.recentTransactions.length === 0) {
    page.drawText('Aucune transaction enregistrée.', { x: MARGIN + 8, y: y - 10, size: 9, font: regular, color: MUTED });
    y -= 20;
  } else {
    for (const trx of data.summary.recentTransactions) {
      checkPageBreak(20);
      const formattedDate = trx.date.slice(0, 10);
      const truncatedLabel = trx.label.length > 26 ? trx.label.slice(0, 24) + '..' : trx.label;
      const amountPrefix = trx.type === 'income' ? '+ ' : '- ';

      page.drawText(formattedDate, { x: MARGIN + 8, y: y - 10, size: 8, font: regular, color: MUTED });
      page.drawText(truncatedLabel, { x: MARGIN + 85, y: y - 10, size: 8, font: regular, color: INK });
      page.drawText(trx.categoryName || trx.category, { x: MARGIN + 260, y: y - 10, size: 8, font: regular, color: MUTED });
      page.drawText(`${amountPrefix}${trx.amount.toFixed(3)}`, {
        x: MARGIN + 370,
        y: y - 10,
        size: 8,
        font: bold,
        color: trx.type === 'income' ? SUCCESS : DANGER,
      });
      page.drawText(trx.receipt ? 'Oui (reçu joint)' : 'Non', {
        x: MARGIN + 450,
        y: y - 10,
        size: 8,
        font: regular,
        color: trx.receipt ? SUCCESS : MUTED,
      });

      page.drawLine({
        start: { x: MARGIN, y: y - 14 },
        end: { x: MARGIN + contentWidth, y: y - 14 },
        thickness: 0.5,
        color: rgb(0.88, 0.88, 0.88),
      });
      y -= 18;
    }
  }

  // Footer on current page
  checkPageBreak(40);
  y -= 20;
  page.drawText('Document généré automatiquement par la plateforme ThirdEye. Fait foi de synthèse financière.', {
    x: MARGIN,
    y,
    size: 8,
    font: regular,
    color: MUTED,
  });

  return doc.save();
}
