import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { buildCampaignReportPdf, type CampaignReportData } from './campaign-report-pdf';

const base: CampaignReportData = {
  campaign: { name: 'Dégustation Été 2026', client: 'Délice', type: 'Dégustation', objective: 'Faire connaître', period: 'du 01/07/2026 au 14/07/2026 (14 jours)', status: 'Terminée' },
  generatedDate: '7 novembre 2026',
  budget: { planned: 10000, spent: 10850.5, remaining: -850.5, percent: 108.5 },
  categories: [
    { name: 'Espaces', allocated: 6000, spent: 6545.5 },
    { name: 'Promoteurs', allocated: null, spent: 4305 },
  ],
  stands: [{ name: 'Allée centrale', place: 'Carrefour La Marsa, Tunis', period: '01/07/2026 - 14/07/2026', price: 5500 }],
  standsRequested: 2,
  standsRefused: 1,
  invoices: { count: 1, amount: 6545.5, paid: 6000, remaining: 545.5, overdue: 1 },
  results: { units: 1200, contacts: 4800, samples: 3000, days: 28 },
  resultsAreSample: true,
  roi: { returns: 9000, roiPercent: -17.1, costPerSale: 9.042, costPerContact: 2.261 },
  expenses: { count: 6, withReceipt: 4 },
  summary: {
    text: 'La campagne a dépassé son budget de 8,5 %, surtout à cause des stands.',
    strengths: ['Beaucoup de clients abordés.'],
    improvements: ['Négocier les stands plus tôt.', 'Saisir les justificatifs pour chaque dépense.'],
    model: 'gemini-test',
  },
};

describe('buildCampaignReportPdf', () => {
  it('builds a readable PDF with every section', async () => {
    const bytes = await buildCampaignReportPdf(base);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getTitle()).toBe('Bilan de campagne - Dégustation Été 2026');
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('builds without AI summary, field results or stands', async () => {
    const bytes = await buildCampaignReportPdf({ ...base, summary: null, results: null, roi: null, stands: [], categories: [] });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('never fails on characters the standard font cannot draw', async () => {
    const bytes = await buildCampaignReportPdf({ ...base, campaign: { ...base.campaign, name: 'Ramadan 🌙 عرض خاص' } });
    expect(bytes.byteLength).toBeGreaterThan(1000);
  });

  it('spreads many stands over several pages', async () => {
    const stands = Array.from({ length: 80 }, (_, i) => ({ ...base.stands[0], name: `Stand ${i + 1}` }));
    expect((await PDFDocument.load(await buildCampaignReportPdf({ ...base, stands }))).getPageCount()).toBeGreaterThan(1);
  });
});
