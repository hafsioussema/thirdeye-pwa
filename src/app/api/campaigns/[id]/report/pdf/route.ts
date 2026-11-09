import { Role } from '@/lib/auth/roles';
import { campaignReport } from '@/lib/campaigns/campaign-report';
import { buildCampaignReportPdf } from '@/lib/campaigns/campaign-report-pdf';
import { route } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';

/** A file name from the campaign's name: ASCII letters and digits only, dashes between words. */
const slug = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'campagne';

export const GET = route(
  {
    summary: 'Download the end-of-campaign report (PDF)',
    description:
      'Budget planned against spent (per category), stands booked, invoices and payments, field results and ROI (marked as sample data until the team module reports real ones), plus an AI summary when GEMINI_API_KEY is set. The model only receives the computed numbers; without it, or if it fails, the report is built without the summary. 404 for a campaign that is not the caller\'s.',
    access: [Role.COMPANY],
    params: idParams,
  },
  async ({ user, params }) => {
    const data = await campaignReport(user, params.id);
    const pdf = await buildCampaignReportPdf(data);
    // Copy into a Uint8Array<ArrayBuffer>: pdf-lib's ArrayBufferLike-backed array is not a valid BodyInit for TS.
    return new Response(new Uint8Array(pdf), {
      headers: {
        'content-type': 'application/pdf',
        'content-length': String(pdf.byteLength),
        'content-disposition': `attachment; filename="bilan-${slug(data.campaign.name)}.pdf"`,
        'x-content-type-options': 'nosniff',
        'cache-control': 'private, no-cache, no-store',
      },
    });
  },
);
