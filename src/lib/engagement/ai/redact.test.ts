import { describe, expect, it } from 'vitest';
import { boundJson, redactComment } from './redact';

describe('comment redaction', () => {
  it('removes e-mails, links, phone numbers and handles', () => {
    const out = redactComment('Appelez-moi au +216 22 333 444 ou ali.ben@mail.tn, voir https://x.tn/a et @ali_b !');
    expect(out).not.toMatch(/216|ali\.ben|https|@ali/);
    expect(out).toContain('[e-mail]');
    expect(out).toContain('[numéro]');
  });
  it('is cut short', () => expect(redactComment('a '.repeat(500), 100).length).toBeLessThanOrEqual(100));
});

describe('bounded tool results', () => {
  it('leaves small results alone and cuts big arrays with a marker', () => {
    expect(boundJson({ a: [1, 2] })).toEqual({ a: [1, 2] });
    const big = boundJson({ rows: Array.from({ length: 500 }, (_, i) => ({ i, text: 'x'.repeat(40) })) }, 1500);
    expect(JSON.stringify(big).length).toBeLessThanOrEqual(1500);
    expect(big.truncated).toBe(true);
  });
});
