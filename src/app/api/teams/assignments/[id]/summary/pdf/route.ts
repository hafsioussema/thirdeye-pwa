import { createTranslator } from 'next-intl';
import messages from '../../../../../../../../messages/en.json';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { missionSummary } from '@/lib/teams/summary';
import { buildSummaryPdf } from '@/lib/teams/summary-pdf';
import { idParams } from '@/lib/users/schemas';

export const GET = route(
  {
    summary: 'Mission summary (PDF)',
    description: "The mission summary as an A4 PDF to send to the brand or the agency. Made on request, never stored. 404 for anyone else's assignment.",
    access: [Role.PROJECT_MANAGER],
    params: idParams,
  },
  async ({ user, params }) => {
    const s = await missionSummary(user, params.id);
    // The module is English; read straight from the catalogue so the file is made the same way everywhere.
    const t = createTranslator({ locale: 'en', messages, namespace: 'App.teams.missionSummary.pdfText' });
    const on = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Tunis' });
    const pdf = await buildSummaryPdf((k, v) => t(k as never, v as never), s, on);
    const name = `mission-${s.promoter.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'summary'}-${s.startsAt}.pdf`;
    return new Response(Buffer.from(pdf), {
      headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${name}"`, 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' },
    });
  },
);
