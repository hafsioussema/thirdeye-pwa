import { Role } from '@/lib/auth/roles';
import { audit } from '@/lib/auth/audit';
import { computeAnalytics } from '@/lib/engagement/analytics';
import { responsesCsv, summaryCsv, summaryPdf } from '@/lib/engagement/exports';
import { exportQuery } from '@/lib/engagement/schemas';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: 'Export engagement results (CSV or PDF)',
    description: 'Same scope as the screens. `format=csv&kind=summary` (one row per session), `format=csv&kind=responses` (one row per answer, customer text included) or `format=pdf` (concise report with metric definitions).',
    access: [Role.COMPANY],
    query: exportQuery,
  },
  async ({ user, query }) => {
    const filter = { campaignId: query.campaignId, sessionIds: query.sessionIds?.split(','), from: query.from, to: query.to };
    audit('engagement.export', { actorId: user.id, format: query.format, kind: query.kind });
    const stamp = new Date().toISOString().slice(0, 10);
    if (query.format === 'pdf') {
      return new Response(Buffer.from(await summaryPdf(user, filter)), { headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="engagement-${stamp}.pdf"`, 'cache-control': 'no-store' } });
    }
    const body = query.kind === 'responses' ? await responsesCsv(user, filter) : summaryCsv(await computeAnalytics(user, filter));
    return new Response(body, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="engagement-${query.kind}-${stamp}.csv"`, 'cache-control': 'no-store' } });
  },
);
