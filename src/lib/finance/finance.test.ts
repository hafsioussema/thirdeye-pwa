import { describe, it, expect } from 'vitest';
import { sumTnd, percentOf, normalizeTnd } from './types';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { buildFinancialReportPdf, fitText, makeWinAnsiSafe } from './report-pdf';
import { evaluateThresholds, nextStatus, normalizeThresholds } from './alerts';
import { DEFAULT_EXPENSE_CATEGORIES, MERGED_EXPENSE_CATEGORIES } from '@/models/ExpenseCategory';
import { EXPENSE_CATEGORIES } from '@/lib/campaigns/types';

describe('Finance Module Core Logic', () => {
  it('correctly normalizes and sums amounts in TND (Tunisian Dinars)', () => {
    expect(normalizeTnd(12.3456)).toBe(12.346);
    expect(sumTnd([10.5, 20.25, 5.125])).toBe(35.875);
    expect(sumTnd([100, -25.5])).toBe(74.5);
  });

  it('accurately computes budget consumption percentages', () => {
    expect(percentOf(80, 100)).toBe(80);
    expect(percentOf(95, 100)).toBe(95);
    expect(percentOf(120, 100)).toBe(120);
    expect(percentOf(0, 100)).toBe(0);
    expect(percentOf(50, 0)).toBe(0); // avoids division by zero
  });

  it('has one system category per campaign expense category, plus digital, and no duplicates', () => {
    const codes = DEFAULT_EXPENSE_CATEGORIES.map((c) => c.code);
    for (const c of EXPENSE_CATEGORIES) expect(codes).toContain(c);
    expect(codes).toContain('digital');
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('merges every former duplicate into an existing system category', () => {
    const codes = new Set<string>(DEFAULT_EXPENSE_CATEGORIES.map((c) => c.code));
    for (const [from, to] of Object.entries(MERGED_EXPENSE_CATEGORIES)) {
      expect(codes.has(from)).toBe(false);
      expect(codes.has(to)).toBe(true);
    }
  });

  it('generates a valid, readable PDF financial report document', async () => {
    const sampleData = {
      companyName: 'Biolait Tunisie',
      generatedDate: '4 novembre 2026',
      summary: {
        totalAllocated: 50000,
        totalExpenses: 34500,
        totalIncome: 5000,
        remainingBalance: 20500,
        globalConsumptionPercent: 69.0,
        alertCount: 1,
        regions: [
          {
            region: 'Tunis',
            allocated: 20000,
            spent: 16500,
            remaining: 3500,
            percent: 82.5,
            allocationsCount: 2,
          },
          {
            region: 'Sfax',
            allocated: 15000,
            spent: 14000,
            remaining: 1000,
            percent: 93.3,
            allocationsCount: 1,
          },
          {
            region: 'Sousse',
            allocated: 15000,
            spent: 4000,
            remaining: 11000,
            percent: 26.7,
            allocationsCount: 1,
          },
        ],
        teams: [
          {
            teamName: 'Équipe Tunis Centre',
            allocated: 20000,
            spent: 16500,
            remaining: 3500,
            percent: 82.5,
            allocationsCount: 2,
          },
          {
            teamName: 'Équipe Sahel & Sud',
            allocated: 30000,
            spent: 18000,
            remaining: 12000,
            percent: 60.0,
            allocationsCount: 2,
          },
        ],
        categories: [
          { category: 'transport', categoryName: 'Transport', totalSpent: 8500, percentageOfTotal: 24.6 },
          { category: 'impression', categoryName: 'Impression', totalSpent: 6000, percentageOfTotal: 17.4 },
          { category: 'evenements', categoryName: 'Événements', totalSpent: 5000, percentageOfTotal: 14.5 },
          { category: 'digital', categoryName: 'Digital', totalSpent: 4000, percentageOfTotal: 11.6 },
          { category: 'salaires_equipe', categoryName: 'Salaires équipe', totalSpent: 11000, percentageOfTotal: 31.9 },
        ],
        recentTransactions: [
          {
            id: '660a1f2b3c4d5e6f7a8b9c01',
            allocationId: null,
            campaignId: null,
            fromCampaign: false,
            type: 'expense' as const,
            amount: 1250,
            currency: 'TND',
            category: 'transport',
            categoryName: 'Transport',
            label: 'Carburant et péages tournée Nord',
            description: null,
            date: '2026-11-03T10:00:00.000Z',
            region: 'Tunis',
            teamId: null,
            teamName: 'Équipe Tunis Centre',
            reference: 'REC-2026-88',
            paymentMethod: 'carte' as const,
            receipt: {
              name: 'recu_total.jpg',
              type: 'image/jpeg',
              size: 245000,
              hasFile: true,
            },
            status: 'validated' as const,
            createdAt: '2026-11-03T10:05:00.000Z',
          },
        ],
      },
      allocations: [],
    };

    const pdfBytes = await buildFinancialReportPdf(sampleData);
    expect(pdfBytes).toBeInstanceOf(Uint8Array);
    expect(pdfBytes.byteLength).toBeGreaterThan(1000);

    // Verify PDF header magic bytes %PDF-
    const header = String.fromCharCode(...pdfBytes.slice(0, 5));
    expect(header).toBe('%PDF-');
  });
});

describe('PDF report robustness', () => {
  const emptySummary = {
    totalAllocated: 0, totalExpenses: 0, totalIncome: 0, remainingBalance: 0,
    globalConsumptionPercent: 0, alertCount: 0, regions: [], teams: [], categories: [], recentTransactions: [],
  };
  const trx = (i: number, label: string) => ({
    id: `t${i}`, allocationId: null, campaignId: null, fromCampaign: false, type: 'expense' as const, amount: 10 + i, currency: 'TND',
    category: 'transport', categoryName: 'Transport', label, description: null, date: '2026-03-15T10:00:00.000Z',
    region: null, teamId: null, teamName: null, reference: null, paymentMethod: null, receipt: null,
    status: 'validated' as const, createdAt: '2026-03-15T10:00:00.000Z',
  });

  it('replaces characters the standard font cannot draw instead of crashing', async () => {
    const doc = await PDFDocument.create();
    const safe = makeWinAnsiSafe(await doc.embedFont(StandardFonts.Helvetica));
    expect(safe('Équipe Sfax')).toBe('Équipe Sfax'); // Latin-1 accents kept
    expect(safe('Kraków ő')).toBe('Kraków o'); // non-WinAnsi accent stripped
    expect(safe('صفاقس')).toBe('?????'); // Arabic replaced
    expect(safe('a\nb\tc')).toBe('a b c');
  });

  it('cuts long text to the column width', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const long = 'Campagne de lancement nationale très longue pour toutes les régions';
    const cut = fitText(long, font, 9, 100);
    expect(cut.endsWith('...')).toBe(true);
    expect(font.widthOfTextAtSize(cut, 9)).toBeLessThanOrEqual(100);
    expect(fitText('Tunis', font, 9, 100)).toBe('Tunis');
  });

  it('builds a multi-page report with Arabic names, allocations and a period', async () => {
    const pdf = await buildFinancialReportPdf({
      companyName: 'شركة تونس',
      generatedDate: '4 novembre 2026',
      periodLabel: 'du 01/01/2026 au 31/03/2026',
      summary: {
        ...emptySummary,
        regions: [{ region: 'صفاقس', allocated: 1000, spent: 950, remaining: 50, percent: 95, allocationsCount: 1 }],
      },
      allocations: [{
        id: 'a1', name: 'Budget Sfax T1 – très long nom de campagne régionale', type: 'region', region: 'صفاقس',
        teamId: null, teamName: null, campaignId: null, categoryCode: null, allocatedAmount: 1000, spentAmount: 950,
        remainingAmount: 50, consumptionPercent: 95, startDate: '2026-01-01T00:00:00.000Z', endDate: '2026-03-31T00:00:00.000Z',
        alertThresholds: [80, 90, 100], triggeredThresholds: [80, 90],
        alertsTriggered: { at80: true, at90: true, at100: false, lastAlertAt: null },
        status: 'active', notes: null, createdAt: '2026-01-01T00:00:00.000Z',
      }],
      transactions: Array.from({ length: 120 }, (_, i) => trx(i, i % 2 ? 'Carburant 🚗 tournée' : 'وقود')),
      transactionsTruncated: true,
    });
    const loaded = await PDFDocument.load(pdf);
    expect(loaded.getPageCount()).toBeGreaterThan(1);
  });
});

describe('Budget threshold alerts', () => {
  const T = [80, 90, 100];

  it('normalizes thresholds: sorted, unique, defaults to 80/90/100', () => {
    expect(normalizeThresholds(undefined)).toEqual([80, 90, 100]);
    expect(normalizeThresholds([])).toEqual([80, 90, 100]);
    expect(normalizeThresholds([95, 50, 50, 75])).toEqual([50, 75, 95]);
  });

  it('uses custom thresholds instead of fixed 80/90/100', () => {
    const r = evaluateThresholds({ spent: 55, allocated: 100, thresholds: [50, 75], previouslyTriggered: [] });
    expect(r.reached).toEqual([50]);
    expect(r.notify).toBe(50);
  });

  it('notifies the highest newly crossed threshold only once', () => {
    const first = evaluateThresholds({ spent: 105, allocated: 100, thresholds: T, previouslyTriggered: [] });
    expect(first.notify).toBe(100);
    expect(first.reached).toEqual([80, 90, 100]);
    const again = evaluateThresholds({ spent: 110, allocated: 100, thresholds: T, previouslyTriggered: first.reached });
    expect(again.notify).toBeNull();
  });

  it('re-arms a threshold when consumption drops back below it', () => {
    // 85% then the envelope is raised: back to 42.5%, 80% is re-armed...
    const lowered = evaluateThresholds({ spent: 85, allocated: 200, thresholds: T, previouslyTriggered: [80] });
    expect(lowered.reached).toEqual([]);
    expect(lowered.notify).toBeNull();
    // ...and notifies again when crossed later
    const back = evaluateThresholds({ spent: 170, allocated: 200, thresholds: T, previouslyTriggered: lowered.reached });
    expect(back.notify).toBe(80);
  });

  it('treats spending on a 0 TND envelope as fully consumed', () => {
    const r = evaluateThresholds({ spent: 10, allocated: 0, thresholds: T, previouslyTriggered: [] });
    expect(r.percent).toBe(Infinity);
    expect(r.notify).toBe(100);
    expect(evaluateThresholds({ spent: 0, allocated: 0, thresholds: T, previouslyTriggered: [] }).notify).toBeNull();
  });

  it('keeps closed allocations closed, otherwise follows consumption', () => {
    expect(nextStatus('closed', 150)).toBe('closed');
    expect(nextStatus('active', 100)).toBe('exceeded');
    expect(nextStatus('exceeded', 60)).toBe('active');
  });
});
