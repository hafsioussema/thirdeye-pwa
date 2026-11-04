import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { getFinanceSummary, listAllocations } from '@/lib/finance/service';
import { buildFinancialReportPdf } from '@/lib/finance/report-pdf';

export const GET = route(
  {
    summary: 'Export automated financial report in PDF',
    description: 'Generates and downloads a comprehensive PDF financial report with KPIs, regional breakdown, team allocations, category spend, and transaction journal.',
    access: [Role.COMPANY, Role.ADMIN],
  },
  async ({ user }) => {
    const [summary, allocations] = await Promise.all([
      getFinanceSummary(user),
      listAllocations(user),
    ]);

    const generatedDate = new Date().toLocaleDateString('fr-FR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const pdfBytes = await buildFinancialReportPdf({
      companyName: user.name || 'Entreprise',
      generatedDate,
      summary,
      allocations,
    });

    return new Response(pdfBytes, {
      headers: {
        'content-type': 'application/pdf',
        'content-length': String(pdfBytes.byteLength),
        'content-disposition': `attachment; filename="rapport-financier-${new Date().toISOString().slice(0, 10)}.pdf"`,
        'cache-control': 'private, no-cache, no-store',
      },
    });
  },
);
