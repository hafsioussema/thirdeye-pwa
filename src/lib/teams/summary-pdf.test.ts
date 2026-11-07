import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { buildSummaryPdf } from './summary-pdf';
import type { MissionSummary } from './schemas';

const t = (key: string, values?: Record<string, string | number>) => `${key}${values ? ` ${JSON.stringify(values)}` : ''}`;

const base: MissionSummary = {
  id: 'a1', status: 'finished', promoter: { id: 'p1', name: 'Sarah Ben Ali' }, storeName: 'Monoprix', place: 'Aisle 7',
  startsAt: '2026-11-02', endsAt: '2026-11-04', shift: { from: '09:00', to: '17:00' }, goals: { sales: 10, contacts: null }, over: true,
  attendance: { present: 1, late: 1, absent: 1, reported: 0, missing: 0, rate: 67, punctuality: 50 }, plannedDays: 3, workedMin: 900,
  totals: { reports: 2, sales: 18, contacts: 70, samples: 45, stockAlerts: 1 }, goalDays: { withGoal: 2, reached: 1 }, salesVsGoal: 90,
  days: [{ day: '2026-11-02', presence: 'present', arrival: '09:00', departure: '17:00', paidMin: 480, report: { sales: 12, contacts: 40, samples: 25, stock: 'ok', goal: 10 }, photos: 1 }],
  photos: [], photoCount: 1, checks: { visits: 1, issues: 1, notes: [{ day: '2026-11-03', note: 'Restock 🙂 the shelf' }] }, evaluation: { rating: 4, attended: true, comment: 'Good' },
};

describe('mission summary PDF', () => {
  it('makes a readable A4 PDF, even with characters the font lacks', async () => {
    const bytes = await buildSummaryPdf(t, base, '7 November 2026');
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe('%PDF-');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toContain('Sarah Ben Ali');
  });

  it('goes on to more pages for a long mission', async () => {
    const days = Array.from({ length: 60 }, (_, i) => ({ ...base.days[0], day: `2026-09-${String((i % 28) + 1).padStart(2, '0')}` }));
    const doc = await PDFDocument.load(await buildSummaryPdf(t, { ...base, days }, '7 November 2026'));
    expect(doc.getPageCount()).toBeGreaterThan(1);
  });
});
