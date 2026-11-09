import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { HttpError } from '@/lib/http/errors';
import { syncCampaignFinance } from '@/lib/finance/campaign-sync';
import { getFinancialReport, type FinancePeriod } from '@/lib/finance/service';
import { buildFinancialReportPdf } from '@/lib/finance/report-pdf';
import { User } from '@/models/User';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ');

const reportQuery = z.object({
  /** First day of the period (inclusive), YYYY-MM-DD. */
  from: day.optional(),
  /** Last day of the period (inclusive), YYYY-MM-DD. */
  to: day.optional(),
});

/** "2026-03-31" -> "31/03/2026" */
const frDay = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

function periodLabel(from?: string, to?: string): string | undefined {
  if (from && to) return `du ${frDay(from)} au ${frDay(to)}`;
  if (from) return `depuis le ${frDay(from)}`;
  if (to) return `jusqu'au ${frDay(to)}`;
  return undefined;
}

export const GET = route(
  {
    summary: 'Export automated financial report in PDF',
    description:
      'Generates and downloads a PDF financial report with KPIs, regional and team breakdowns, allocation details, category spend and the transaction journal. Optional `from`/`to` (YYYY-MM-DD, inclusive) restrict it to a period.',
    access: [Role.COMPANY, Role.ADMIN],
    query: reportQuery,
  },
  async ({ user, query }) => {
    const period: FinancePeriod = {
      from: query.from ? new Date(`${query.from}T00:00:00.000Z`) : undefined,
      to: query.to ? new Date(`${query.to}T23:59:59.999Z`) : undefined,
    };
    if (period.from && Number.isNaN(period.from.getTime())) throw new HttpError(400, 'Date de début invalide');
    if (period.to && Number.isNaN(period.to.getTime())) throw new HttpError(400, 'Date de fin invalide');
    if (period.from && period.to && period.from > period.to) {
      throw new HttpError(400, 'La date de début doit précéder la date de fin', 'INVALID_PERIOD');
    }

    await syncCampaignFinance(user.id); // the report includes every campaign
    // Principal carries no display name: read it from the user record.
    const [report, owner] = await Promise.all([
      getFinancialReport(user, period),
      User.findById(user.id).select('name').lean(),
    ]);
    const generatedDate = new Date().toLocaleDateString('fr-FR', { year: 'numeric', month: 'long', day: 'numeric' });

    const pdfBytes = await buildFinancialReportPdf({
      companyName: owner?.name || 'Entreprise',
      generatedDate,
      periodLabel: periodLabel(query.from, query.to),
      summary: report.summary,
      allocations: report.allocations,
      transactions: report.transactions,
      transactionsTruncated: report.transactionsTruncated,
    });

    const suffix = query.from || query.to ? `${query.from ?? 'debut'}_${query.to ?? 'aujourdhui'}` : new Date().toISOString().slice(0, 10);
    // Copy into a Uint8Array<ArrayBuffer>: pdf-lib's ArrayBufferLike-backed array is not a valid BodyInit for TS.
    return new Response(new Uint8Array(pdfBytes), {
      headers: {
        'content-type': 'application/pdf',
        'content-length': String(pdfBytes.byteLength),
        'content-disposition': `attachment; filename="rapport-financier-${suffix}.pdf"`,
        'cache-control': 'private, no-cache, no-store',
      },
    });
  },
);
