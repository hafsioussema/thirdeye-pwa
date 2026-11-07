import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { APICallError, generateText, Output } from 'ai';
import type { z } from 'zod';
import { env } from '../env';

/**
 * The one door to an AI model for Campaigns (campaign ideas, budget explanation, receipt text): Google Gemini through
 * the Vercel AI SDK, set by GEMINI_API_KEY and GEMINI_MODELS (same key and models as the logistics helpers in
 * src/lib/ai/gemini.ts). The models are tried in order: the next one takes over when one is out of quota, overloaded,
 * too slow or answers off schema. Server side only: the key never leaves this file, and nothing is logged but the kind
 * of failure.
 */

/** Whether the Campaigns AI features are offered (pages hide their buttons otherwise). */
export const campaignAiEnabled = () => Boolean(env().geminiApiKey);

export type CampaignAsk<T> = {
  /** For the logs only. */
  task: string;
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  temperature?: number;
  /** Per model tried. */
  timeoutMs?: number;
};

/**
 * The first Gemini model that answers in `schema`, and its name. Throws when AI is not set up or no model could
 * answer: callers turn that into their own error (AI_DISABLED is checked first with campaignAiEnabled).
 */
export async function askCampaignAi<T>(a: CampaignAsk<T>): Promise<{ output: T; model: string }> {
  const { geminiApiKey: apiKey, geminiModels } = env();
  if (!apiKey) throw new Error('AI_DISABLED');
  const google = createGoogleGenerativeAI({ apiKey });
  for (const model of geminiModels) {
    try {
      const { output } = await generateText({
        model: google(model),
        system: a.system,
        prompt: a.prompt,
        output: Output.object({ schema: a.schema }),
        temperature: a.temperature ?? 0.3,
        maxRetries: 1, // one more try on a passing server error, then the next model
        abortSignal: AbortSignal.timeout(a.timeoutMs ?? 20_000),
      });
      return { output, model };
    } catch (e) {
      if (APICallError.isInstance(e) && (e.statusCode === 401 || e.statusCode === 403)) {
        console.error(`${a.task}: the AI key was refused`);
        throw new Error('AI_KEY_REFUSED'); // the next model would be refused too
      }
      console.error(`${a.task} failed`, model, e instanceof Error ? e.name : 'unknown');
    }
  }
  throw new Error('AI_FAILED');
}

/** Model text goes on screen: no em or en dashes (project copy rule), no stray whitespace, bounded length. */
export const clean = (s: string, max: number) => s.replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim().slice(0, max);
