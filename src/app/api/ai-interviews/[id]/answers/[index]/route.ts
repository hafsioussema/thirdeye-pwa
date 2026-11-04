import { Role } from '@/lib/auth/roles';
import { HttpError } from '@/lib/http/errors';
import { route } from '@/lib/http/route';
import { answerParams, answerResponse } from '@/lib/ai-interviews/schemas';
import { MAX_MEDIA_BYTES, submitAnswer } from '@/lib/ai-interviews/service';

export const POST = route(
  {
    summary: 'Send the answer to the open question',
    description:
      'multipart/form-data: `media` (the recorded answer: WebM or MP4 video, or WebM, Ogg, MP4, MP3 audio; at most 4 MB; optional when nothing ' +
      'could be recorded), `kind` (`video` or `audio`), `durationSeconds`, and `transcript` (what the browser heard, the fallback when Whisper is ' +
      'unavailable). The sound is transcribed by Groq Whisper. After the last answer the interview is analysed and the project manager notified. ' +
      '409 `NOT_OPEN` or `TIME_UP`, 413 `MEDIA_TOO_LARGE`, 400 `MEDIA_FORMAT`.',
    access: [Role.SALES_PROMOTER],
    params: answerParams,
    response: answerResponse,
  },
  async ({ req, user, params }) => {
    if (Number(req.headers.get('content-length') ?? 0) > MAX_MEDIA_BYTES + 64 * 1024) throw new HttpError(413, 'Recording too large', 'MEDIA_TOO_LARGE');
    const form = await req.formData().catch(() => {
      throw new HttpError(400, 'Body must be multipart/form-data');
    });
    const media = form.get('media');
    const duration = Number(form.get('durationSeconds') ?? 0);
    const transcript = form.get('transcript');
    return submitAnswer(user, params.id, {
      index: params.index,
      media: media instanceof File && media.size > 0 ? new Uint8Array(await media.arrayBuffer()) : undefined,
      video: form.get('kind') === 'video',
      durationSeconds: Number.isFinite(duration) ? duration : 0,
      browserTranscript: typeof transcript === 'string' ? transcript : undefined,
    });
  },
);
