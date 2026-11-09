import { Readable } from 'node:stream';
import { Role } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { answerParams } from '@/lib/ai-interviews/schemas';
import { openAnswerMedia } from '@/lib/ai-interviews/service';

export const GET = route(
  {
    summary: "Watch an applicant's answer",
    description:
      'The recorded answer of one question (a video, or audio when the agent had no camera), for the project manager who owns the offer. ' +
      'Supports `Range` so the player can seek. 404 otherwise or when nothing was recorded.',
    access: [Role.PROJECT_MANAGER],
    params: answerParams,
  },
  async ({ req, user, params }) => {
    const { stream, mimeType, size } = await openAnswerMedia(user, params.id, params.index);
    const headers: Record<string, string> = {
      'content-type': mimeType,
      'accept-ranges': 'bytes',
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
    };
    // "bytes=start-end": the video player asks for parts of the file when the project manager seeks.
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '');
    if (range && size > 0) {
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      stream.destroy();
      if (start >= size || start > end) return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${size}` } });
      const part = (await openAnswerMedia(user, params.id, params.index)).stream.start(start).end(end + 1);
      return new Response(Readable.toWeb(part) as ReadableStream, {
        status: 206,
        headers: { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': String(end - start + 1) },
      });
    }
    return new Response(Readable.toWeb(stream) as ReadableStream, { headers: { ...headers, 'content-length': String(size) } });
  },
);
