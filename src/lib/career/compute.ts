import { CAREER_RULES, CareerLevelKey, type CareerCriterion, type CareerLevelRule, type CareerRules } from './levels';

export type CareerStats = {
  missions?: number;
  hours?: number;
  ratingAvg?: number;
  ratingCount?: number;
  reliability?: number;
};

export type LevelCriterion = { criterion: CareerCriterion; required: number; actual: number };

export type LevelResult = {
  level: CareerLevelKey;
  nextLevel: CareerLevelKey | null;
  met: LevelCriterion[];
  missing: LevelCriterion[];
  eligibleForPromotion: boolean;
};

const automaticLevels = [CareerLevelKey.BEGINNER, CareerLevelKey.CONFIRMED, CareerLevelKey.SENIOR] as const;
const criteria: Array<[CareerCriterion, keyof CareerLevelRule]> = [
  ['missions', 'missionsMin'],
  ['hours', 'heuresMin'],
  ['ratingAvg', 'noteMoyenneMin'],
  ['reliability', 'fiabiliteMin'],
  ['ratingCount', 'nbEvaluationsMin'],
];

function actualValue(stats: CareerStats, criterion: CareerCriterion) {
  const value = stats[criterion];
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function explain(stats: CareerStats, rule: CareerLevelRule) {
  return criteria.map(([criterion, ruleKey]) => ({ criterion, required: rule[ruleKey], actual: actualValue(stats, criterion) }));
}

function meets(stats: CareerStats, rule: CareerLevelRule) {
  return explain(stats, rule).every(({ required, actual }) => actual >= required);
}

export function computeLevel(stats: CareerStats, rules: CareerRules = CAREER_RULES): LevelResult {
  let level: (typeof automaticLevels)[number] = CareerLevelKey.BEGINNER;
  for (const candidate of automaticLevels) {
    if (meets(stats, rules.levels[candidate])) level = candidate;
  }

  const levelIndex = automaticLevels.indexOf(level);
  const nextLevel = level === CareerLevelKey.SENIOR ? CareerLevelKey.PROJECT_MANAGER : automaticLevels[levelIndex + 1] ?? null;
  const nextRule = nextLevel ? rules.levels[nextLevel] : rules.levels[CareerLevelKey.PROJECT_MANAGER];
  const explanation = explain(stats, nextRule);
  return {
    level,
    nextLevel,
    met: explanation.filter(({ required, actual }) => actual >= required),
    missing: explanation.filter(({ required, actual }) => actual < required),
    eligibleForPromotion: meets(stats, rules.levels[CareerLevelKey.PROJECT_MANAGER]),
  };
}
