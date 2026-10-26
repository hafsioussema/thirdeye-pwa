import { describe, expect, it } from 'vitest';
import { type Question, questionSchema, surveyIssues, validateAnswers } from './survey-schema';

const q = (o: Partial<Question> & Pick<Question, 'id' | 'type'>): Question => questionSchema.parse({ prompt: `Question ${o.id}`, ...o });
const opts = (...ids: string[]) => ids.map((id) => ({ id, label: id.toUpperCase() }));

const survey: Question[] = [
  q({ id: 'overall', type: 'rating', required: true, metric: 'overall_rating' }),
  q({ id: 'why_low', type: 'single', options: opts('price', 'taste', 'other'), showIf: { questionId: 'overall', op: 'lte', value: 3 } }),
  q({ id: 'flavours', type: 'multiple', options: opts('nature', 'fraise', 'vanille'), maxSelect: 2 }),
  q({ id: 'comment', type: 'text', maxLength: 50 }),
];

describe('survey structure', () => {
  it('accepts a valid survey', () => expect(surveyIssues(survey)).toEqual([]));

  it('needs questions, unique ids and at least 2 options for choices', () => {
    expect(surveyIssues([])).toHaveLength(1);
    expect(surveyIssues([survey[0], survey[0]]).some((i) => i.message.includes('duplicate question'))).toBe(true);
    expect(surveyIssues([q({ id: 'cc', type: 'single', options: opts('aa') })]).some((i) => i.path.endsWith('options'))).toBe(true);
  });

  it('rejects a condition on a later, missing or self question (so no cycle can exist)', () => {
    const early = q({ id: 'qa', type: 'rating', showIf: { questionId: 'qb', op: 'gte', value: 2 } });
    const later = q({ id: 'qb', type: 'rating' });
    expect(surveyIssues([early, later])[0].path).toContain('showIf.questionId');
    const self = q({ id: 'qa', type: 'rating', showIf: { questionId: 'qa', op: 'gte', value: 2 } });
    expect(surveyIssues([self])[0].path).toContain('showIf.questionId');
    expect(surveyIssues([q({ id: 'qa', type: 'rating', showIf: { questionId: 'zz', op: 'eq', value: 1 } })])[0].path).toContain('showIf.questionId');
  });

  it('rejects conditions that cannot be evaluated', () => {
    const base = q({ id: 'rr', type: 'rating' });
    expect(surveyIssues([base, q({ id: 'xx', type: 'text', showIf: { questionId: 'rr', op: 'includes', value: 1 } })]).length).toBeGreaterThan(0);
    expect(surveyIssues([base, q({ id: 'xx', type: 'text', showIf: { questionId: 'rr', op: 'lte', value: 9 } })]).length).toBeGreaterThan(0);
    const choice = q({ id: 'cc', type: 'single', options: opts('aa', 'bb') });
    expect(surveyIssues([choice, q({ id: 'xx', type: 'text', showIf: { questionId: 'cc', op: 'eq', value: 'nope' } })]).length).toBeGreaterThan(0);
    expect(surveyIssues([choice, q({ id: 'xx', type: 'text', showIf: { questionId: 'cc', op: 'eq', value: 'aa' } })])).toEqual([]);
    const text = q({ id: 'tt', type: 'text' });
    expect(surveyIssues([text, q({ id: 'xx', type: 'text', showIf: { questionId: 'tt', op: 'eq', value: 'aa' } })]).length).toBeGreaterThan(0);
  });

  it('allows one satisfaction score, and only on a rating', () => {
    expect(surveyIssues([survey[0], q({ id: 'o2', type: 'rating', metric: 'overall_rating' })]).length).toBeGreaterThan(0);
    expect(surveyIssues([q({ id: 'oo', type: 'text', metric: 'overall_rating' })]).length).toBeGreaterThan(0);
  });

  it('rejects unknown fields and bad ids', () => {
    expect(questionSchema.safeParse({ id: 'ok_1', type: 'text', prompt: 'x', extra: 1 }).success).toBe(false);
    expect(questionSchema.safeParse({ id: 'Bad Id', type: 'text', prompt: 'x' }).success).toBe(false);
  });
});

describe('answers', () => {
  it('accepts a complete valid submission and normalizes it', () => {
    const r = validateAnswers(survey, { overall: 5, flavours: ['nature', 'fraise'], comment: '  Très bon  ' });
    expect(r).toEqual({ ok: true, answers: [{ questionId: 'overall', n: 5 }, { questionId: 'flavours', c: ['nature', 'fraise'] }, { questionId: 'comment', t: 'Très bon' }] });
  });

  it('requires required visible questions', () => {
    expect(validateAnswers(survey, {})).toEqual({ ok: false, errors: [{ questionId: 'overall', code: 'required' }] });
  });

  it('shows a conditional question only when its rule holds, and refuses an answer to a hidden one', () => {
    expect(validateAnswers(survey, { overall: 2, why_low: 'price' }).ok).toBe(true);
    expect(validateAnswers(survey, { overall: 5, why_low: 'price' })).toEqual({ ok: false, errors: [{ questionId: 'why_low', code: 'hidden' }] });
    // hidden because its parent was not answered at all
    expect(validateAnswers([q({ id: 'qa', type: 'rating' }), q({ id: 'qb', type: 'text', showIf: { questionId: 'qa', op: 'gte', value: 1 } })], { qb: 'x' })).toEqual({ ok: false, errors: [{ questionId: 'qb', code: 'hidden' }] });
  });

  it('rejects invalid values', () => {
    const bad = (raw: Record<string, number | string | string[]>) => validateAnswers(survey, { overall: 4, ...raw });
    expect(bad({ overall: 6 }).ok).toBe(false);
    expect(bad({ overall: 3.5 }).ok).toBe(false);
    expect(bad({ overall: '4' }).ok).toBe(false);
    expect(bad({ flavours: ['nature', 'fraise', 'vanille'] }).ok).toBe(false); // over maxSelect
    expect(bad({ flavours: ['nature', 'nature'] }).ok).toBe(false);
    expect(bad({ flavours: ['chocolat'] }).ok).toBe(false);
    expect(bad({ comment: 'x'.repeat(51) }).ok).toBe(false);
    expect(bad({ ghost: 1 })).toEqual({ ok: false, errors: [{ questionId: 'ghost', code: 'unknown' }] });
  });

  it('keeps markup as inert text and strips control characters', () => {
    const r = validateAnswers(survey, { overall: 4, comment: '<img src=x onerror=alert(1)>\u0000' });
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.answers.find((a) => a.questionId === 'comment')?.t).toBe('<img src=x onerror=alert(1)>');
  });
});
