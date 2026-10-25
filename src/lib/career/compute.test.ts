import { describe, expect, it } from 'vitest';
import { computeLevel } from './compute';
import { CAREER_RULES, CareerLevelKey } from './levels';

const confirmed = {
  missions: 5,
  hours: 20,
  ratingAvg: 3.5,
  ratingCount: 3,
  reliability: 70,
};

describe('computeLevel', () => {
  it('starts at beginner and explains missing data', () => {
    const result = computeLevel({});

    expect(result.level).toBe(CareerLevelKey.BEGINNER);
    expect(result.nextLevel).toBe(CareerLevelKey.CONFIRMED);
    expect(result.met).toEqual([]);
    expect(result.missing).toHaveLength(5);
    expect(result.missing.every((criterion) => criterion.actual === 0)).toBe(true);
    expect(result.eligibleForPromotion).toBe(false);
  });

  it('promotes at the exact confirmed and senior boundaries', () => {
    expect(computeLevel(confirmed).level).toBe(CareerLevelKey.CONFIRMED);
    expect(
      computeLevel({
        missions: 20,
        hours: 100,
        ratingAvg: 4.2,
        ratingCount: 10,
        reliability: 85,
      }),
    ).toMatchObject({ level: CareerLevelKey.SENIOR, nextLevel: CareerLevelKey.PROJECT_MANAGER });
  });

  it('does not assign project manager automatically but marks promotion eligibility', () => {
    const projectManagerRule = CAREER_RULES.levels[CareerLevelKey.PROJECT_MANAGER];
    const result = computeLevel({
      missions: projectManagerRule.missionsMin,
      hours: projectManagerRule.heuresMin,
      ratingAvg: projectManagerRule.noteMoyenneMin,
      ratingCount: projectManagerRule.nbEvaluationsMin,
      reliability: projectManagerRule.fiabiliteMin,
    });

    expect(result.level).toBe(CareerLevelKey.SENIOR);
    expect(result.nextLevel).toBe(CareerLevelKey.PROJECT_MANAGER);
    expect(result.eligibleForPromotion).toBe(true);
    expect(result.missing).toEqual([]);
  });

  it('keeps a criterion missing when it is just below its boundary', () => {
    const result = computeLevel({ ...confirmed, ratingAvg: 3.49 });

    expect(result.level).toBe(CareerLevelKey.BEGINNER);
    expect(result.missing).toContainEqual({ criterion: 'ratingAvg', required: 3.5, actual: 3.49 });
  });

  it('handles zero evaluations without inventing a rating', () => {
    const result = computeLevel({ missions: 20, hours: 100, ratingAvg: 5, ratingCount: 0, reliability: 100 });

    expect(result.level).toBe(CareerLevelKey.BEGINNER);
    expect(result.missing).toContainEqual({ criterion: 'ratingCount', required: 3, actual: 0 });
  });
});
