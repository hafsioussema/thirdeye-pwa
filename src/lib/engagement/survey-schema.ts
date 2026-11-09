import { z } from 'zod';
import { LIMITS, QUESTION_TYPES, RATING_MAX, type QuestionType } from './constants';

// Shared by the server and client components (builder, public form): no server-only imports here.

/** A stable identifier: chosen once, never reused for another meaning, so answers and analytics stay comparable. */
export const slugId = z.string().regex(/^[a-z][a-z0-9_]{1,31}$/, 'must be 2-32 chars: a-z, 0-9, _, starting with a letter');

const optionSchema = z.strictObject({ id: slugId, label: z.string().trim().min(1).max(LIMITS.optionLabel) });

export const CONDITION_OPS = ['eq', 'neq', 'lte', 'gte', 'includes'] as const;
export type ConditionOp = (typeof CONDITION_OPS)[number];

/** "Show this question only if the answer to an EARLIER question matches." One rule, no nesting. */
const conditionSchema = z.strictObject({
  questionId: slugId,
  op: z.enum(CONDITION_OPS),
  value: z.union([z.string().min(1).max(40), z.number().int()]),
});

/** An image shown with a question: the key of an uploaded EngagementImage of the same brand, and its alt text (required: screen readers). */
export const imageRefSchema = z.strictObject({ key: z.string().regex(/^[a-f\d]{32}$/), alt: z.string().trim().min(1).max(160) });
export type ImageRef = z.infer<typeof imageRefSchema>;
/** Where a question image is served from (public: the customer's page needs no login). */
export const imageUrl = (key: string) => `/api/engagement/public/images/${key}`;

export const questionSchema = z.strictObject({
  id: slugId,
  type: z.enum(QUESTION_TYPES),
  prompt: z.string().trim().min(1).max(LIMITS.prompt),
  required: z.boolean().default(false),
  options: z.array(optionSchema).max(LIMITS.options).default([]),
  /** Multiple choice: how many options may be ticked. */
  maxSelect: z.number().int().min(1).max(LIMITS.options).optional(),
  /** Text: characters accepted. */
  maxLength: z.number().int().min(1).max(LIMITS.textMax).optional(),
  /** The single rating question analytics treats as the satisfaction score. */
  metric: z.literal('overall_rating').optional(),
  showIf: conditionSchema.optional(),
  /** Optional picture shown above the question (a product, a shelf, a packaging to react to). */
  image: imageRefSchema.optional(),
});
export type Question = z.infer<typeof questionSchema>;

export type SurveyIssue = { path: string; message: string };

/** Everything a survey must satisfy before it can be published. Pure: used by the builder, the API and the tests. */
export function surveyIssues(questions: Question[]): SurveyIssue[] {
  const issues: SurveyIssue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });
  if (questions.length === 0) add('questions', 'a survey needs at least one question');
  if (questions.length > LIMITS.questions) add('questions', `at most ${LIMITS.questions} questions`);

  const seen = new Map<string, number>();
  questions.forEach((q, i) => {
    const p = `questions.${i}`;
    if (seen.has(q.id)) add(`${p}.id`, `duplicate question id "${q.id}"`);
    seen.set(q.id, i);

    const choice = q.type === 'single' || q.type === 'multiple';
    if (choice && q.options.length < 2) add(`${p}.options`, 'a choice question needs at least 2 options');
    if (!choice && q.options.length > 0) add(`${p}.options`, 'only choice questions have options');
    if (new Set(q.options.map((o) => o.id)).size !== q.options.length) add(`${p}.options`, 'duplicate option id');
    if (q.maxSelect !== undefined && q.type !== 'multiple') add(`${p}.maxSelect`, 'only multiple choice questions have maxSelect');
    if (q.maxSelect !== undefined && q.maxSelect > q.options.length) add(`${p}.maxSelect`, 'more than the number of options');
    if (q.maxLength !== undefined && q.type !== 'text') add(`${p}.maxLength`, 'only text questions have maxLength');
    if (q.metric && q.type !== 'rating') add(`${p}.metric`, 'the satisfaction score must be a rating question');

    if (q.showIf) {
      const at = seen.get(q.showIf.questionId);
      // Referring only to an earlier question makes cycles impossible by construction.
      if (at === undefined || at >= i) {
        add(`${p}.showIf.questionId`, 'a condition must refer to an earlier question');
        return;
      }
      const ref = questions[at];
      const { op, value } = q.showIf;
      if (ref.type === 'text') add(`${p}.showIf`, 'a condition cannot depend on a free-text question');
      else if (ref.type === 'rating') {
        if (!['eq', 'neq', 'lte', 'gte'].includes(op)) add(`${p}.showIf.op`, 'a rating supports eq, neq, lte, gte');
        if (typeof value !== 'number' || value < 1 || value > RATING_MAX) add(`${p}.showIf.value`, `must be a number from 1 to ${RATING_MAX}`);
      } else {
        const allowed = ref.type === 'single' ? ['eq', 'neq'] : ['includes'];
        if (!allowed.includes(op)) add(`${p}.showIf.op`, `${ref.type} supports ${allowed.join(', ')}`);
        if (typeof value !== 'string' || !ref.options.some((o) => o.id === value)) add(`${p}.showIf.value`, 'must be an option id of the referenced question');
      }
    }
  });
  if (questions.filter((q) => q.metric).length > 1) add('questions', 'at most one satisfaction score question');
  return issues;
}

/** One stored answer. `n` rating, `c` chosen option ids, `t` text. */
export type Answer = { questionId: string; n?: number; c?: string[]; t?: string };
/** What the form sends: question id -> number | string | string[]. */
export type RawAnswers = Record<string, number | string | string[]>;

export type AnswerError = { questionId: string; code: 'unknown' | 'hidden' | 'required' | 'invalid' };

function holds(q: Question, given: Answer | undefined): boolean {
  if (!q.showIf || !given) return false;
  const { op, value } = q.showIf;
  if (given.n !== undefined && typeof value === 'number') {
    return op === 'eq' ? given.n === value : op === 'neq' ? given.n !== value : op === 'lte' ? given.n <= value : op === 'gte' ? given.n >= value : false;
  }
  if (given.c && typeof value === 'string') {
    return op === 'eq' ? given.c.length === 1 && given.c[0] === value : op === 'neq' ? !given.c.includes(value) : op === 'includes' ? given.c.includes(value) : false;
  }
  return false;
}

/** Which questions the form shows for the answers given so far (the same rule the server applies). */
export function visibleQuestionIds(questions: Question[], raw: RawAnswers): Set<string> {
  const shown = new Set<string>();
  const answered = new Map<string, Answer>();
  for (const q of questions) {
    if (q.showIf && !holds(q, answered.get(q.showIf.questionId))) continue;
    shown.add(q.id);
    const v = raw[q.id];
    if (typeof v === 'number') answered.set(q.id, { questionId: q.id, n: v });
    else if (typeof v === 'string' && q.type === 'single' && v) answered.set(q.id, { questionId: q.id, c: [v] });
    else if (Array.isArray(v) && v.length) answered.set(q.id, { questionId: q.id, c: v });
  }
  return shown;
}

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
/** Plain text only: control characters out, whitespace tidied. HTML is never interpreted anywhere (React escapes, CSV/PDF are text). */
export const cleanText = (s: string) => s.replace(CONTROL, '').replace(/\r\n?/g, '\n').trim();

/**
 * Checks what a customer sent against the exact survey version they were shown. Questions whose condition is false are
 * hidden: an answer to one is refused (not silently dropped) so the stored data always matches what was displayed.
 */
export function validateAnswers(questions: Question[], raw: RawAnswers): { ok: true; answers: Answer[] } | { ok: false; errors: AnswerError[] } {
  const errors: AnswerError[] = [];
  const byId = new Map(questions.map((q) => [q.id, q]));
  for (const id of Object.keys(raw)) if (!byId.has(id)) errors.push({ questionId: id, code: 'unknown' });

  const answered = new Map<string, Answer>();
  for (const q of questions) {
    const visible = !q.showIf || holds(q, answered.get(q.showIf.questionId));
    const value = raw[q.id];
    const present = value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0);
    if (!visible) {
      if (present) errors.push({ questionId: q.id, code: 'hidden' });
      continue;
    }
    if (!present) {
      if (q.required) errors.push({ questionId: q.id, code: 'required' });
      continue;
    }
    const bad = () => errors.push({ questionId: q.id, code: 'invalid' });
    if (q.type === 'rating') {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > RATING_MAX) bad();
      else answered.set(q.id, { questionId: q.id, n: value });
    } else if (q.type === 'single') {
      if (typeof value !== 'string' || !q.options.some((o) => o.id === value)) bad();
      else answered.set(q.id, { questionId: q.id, c: [value] });
    } else if (q.type === 'multiple') {
      const ids = Array.isArray(value) ? value : null;
      const max = q.maxSelect ?? q.options.length;
      if (!ids || new Set(ids).size !== ids.length || ids.length > max || ids.some((v) => typeof v !== 'string' || !q.options.some((o) => o.id === v))) bad();
      else answered.set(q.id, { questionId: q.id, c: ids });
    } else {
      const text = typeof value === 'string' ? cleanText(value) : null;
      if (text === null || text.length > (q.maxLength ?? LIMITS.textDefault)) bad();
      else if (text.length > 0) answered.set(q.id, { questionId: q.id, t: text });
      else if (q.required) errors.push({ questionId: q.id, code: 'required' });
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, answers: [...answered.values()] };
}

/** Two question definitions measure the same thing: same type, same scale, same option ids. Used before comparing. */
export const questionSignature = (q: Pick<Question, 'type' | 'options'>): string => `${q.type as QuestionType}:${q.options.map((o) => o.id).join(',')}`;
