import { Readable } from 'node:stream';
import { Role } from '@/lib/auth/roles';
import { contractPdf } from '@/lib/campaigns/contracts';
import { contractParams } from '@/lib/campaigns/schemas';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: 'Download a stand contract PDF',
    description: 'Exactly the bytes whose SHA-256 is signed and registered on chain. 404 while the contract is pending.',
    access: [Role.COMPANY, Role.HYPERMARKET], // the two parties
    params: contractParams,
  },
  async ({ user, params }) => {
    const pdf = await contractPdf(user, params.id, params.contractId);
    return new Response(Readable.toWeb(pdf.stream) as ReadableStream, {
      headers: {
        'content-type': 'application/pdf',
        'content-length': String(pdf.size),
        'content-disposition': `inline; filename="${pdf.name}"`,
        'x-content-type-options': 'nosniff',
        'cache-control': 'private, no-store',
      },
    });
  },
);
