import { z } from 'zod';
import { Role } from '@/lib/auth/roles';
import { aiStatus, listRuns, runAnalyst } from '@/lib/engagement/ai/analyst';
import { aiRunBody } from '@/lib/engagement/schemas';
import { route } from '@/lib/http/route';

export const GET = route(
  {
    summary: 'AI analyst: availability and recent runs',
    description: 'Without GROQ_API_KEY `status.available` is false and the rest of the module keeps working.',
    access: [Role.COMPANY],
    query: z.strictObject({}),
  },
  async ({ user }) => ({ status: aiStatus(), runs: await listRuns(user) }),
);

export const POST = route(
  {
    summary: 'Ask the AI analyst to investigate results',
    description:
      'A bounded tool-calling agent (Groq through the Vercel AI SDK): at most 8 steps, 45 s, 1800 output tokens, 20 runs per hour, one at a time per brand. It can read metrics and anonymized comments of the sessions in scope and save suggestions; it cannot change anything. ' +
      'An identical question on unchanged data returns the earlier analysis (`cached`). 503 AI_DISABLED without a key; a provider failure is returned as a run with `status: "failed"` and an `errorCode` (AI_QUOTA, AI_TIMEOUT, AI_BAD_OUTPUT, AI_FAILED).',
    access: [Role.COMPANY],
    body: aiRunBody,
  },
  async ({ user, body }) => runAnalyst(user, body),
);
