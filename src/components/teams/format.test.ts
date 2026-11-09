import { describe, expect, it } from 'vitest';
import { formatWorkDays } from './format';

const range = (from: string, to: string) => `${from} to ${to}`;

describe('work days in words', () => {
  it('joins runs of days', () => {
    expect(formatWorkDays(['monday', 'tuesday', 'wednesday', 'thursday', 'friday'], range)).toBe('Mon to Fri');
    expect(formatWorkDays(['monday', 'wednesday', 'friday'], range)).toBe('Mon, Wed, Fri');
    expect(formatWorkDays(['saturday', 'sunday'], range)).toBe('Sat, Sun');
    expect(formatWorkDays(['friday', 'monday', 'tuesday', 'wednesday', 'saturday'], range)).toBe('Mon to Wed, Fri, Sat');
  });
});
