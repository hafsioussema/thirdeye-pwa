import { describe, expect, it } from 'vitest';
import { levelAfterEvaluation, statsFromEvaluations, type EvaluationInput } from './evaluations';
import { CareerLevelKey } from './levels';

const good: EvaluationInput = { rating: 4, attended: true, onTime: true, incidents: 0, hours: 8 };

describe('statsFromEvaluations', () => {
  it('is all zero without evaluations', () => {
    expect(statsFromEvaluations([])).toEqual({ missions: 0, hours: 0, ratingAvg: 0, ratingCount: 0, reliability: 0 });
  });

  it('counts missions and hours only when the promoter came, but every evaluation for the rating', () => {
    const stats = statsFromEvaluations([good, { ...good, rating: 5, hours: 16 }, { rating: 1, attended: false, onTime: false, incidents: 0, hours: 0 }]);
    expect(stats.missions).toBe(2);
    expect(stats.hours).toBe(24);
    expect(stats.ratingCount).toBe(3);
    expect(stats.ratingAvg).toBe(3.33);
  });

  it('gives a perfect record full reliability and lowers it for no-shows, lateness and incidents', () => {
    expect(statsFromEvaluations([good, good]).reliability).toBe(96); // 35 + 25 + 20 + ratings 80 % × 20
    const shaky = statsFromEvaluations([good, { ...good, onTime: false, incidents: 2 }, { ...good, attended: false, hours: 0 }]);
    expect(shaky.reliability).toBeLessThan(80);
  });
});

describe('levelAfterEvaluation', () => {
  it('stays Beginner until every Confirmed threshold is met', () => {
    expect(levelAfterEvaluation(statsFromEvaluations([good, good, good, good]), CareerLevelKey.BEGINNER)).toBe(CareerLevelKey.BEGINNER); // 4 missions
    expect(levelAfterEvaluation(statsFromEvaluations(Array(5).fill(good)), CareerLevelKey.BEGINNER)).toBe(CareerLevelKey.CONFIRMED);
  });

  it('can go down again when new evaluations are bad', () => {
    const stats = statsFromEvaluations([...Array(5).fill(good), ...Array(5).fill({ rating: 1, attended: false, onTime: false, incidents: 3, hours: 0 })]);
    expect(levelAfterEvaluation(stats, CareerLevelKey.CONFIRMED)).toBe(CareerLevelKey.BEGINNER);
  });

  it('reaches Senior with sustained volume, quality and reliability', () => {
    expect(levelAfterEvaluation(statsFromEvaluations(Array(20).fill({ ...good, rating: 5 })), CareerLevelKey.CONFIRMED)).toBe(CareerLevelKey.SENIOR);
  });

  it('never takes the Project manager level away (an HR decision)', () => {
    expect(levelAfterEvaluation(statsFromEvaluations([good]), CareerLevelKey.PROJECT_MANAGER)).toBe(CareerLevelKey.PROJECT_MANAGER);
  });
});
