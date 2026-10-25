export const CareerLevelKey = {
  BEGINNER: 'BEGINNER',
  CONFIRMED: 'CONFIRMED',
  SENIOR: 'SENIOR',
  PROJECT_MANAGER: 'PROJECT_MANAGER',
} as const;
export type CareerLevelKey = (typeof CareerLevelKey)[keyof typeof CareerLevelKey];

/**
 * Ordre des niveaux de carrière (du plus bas au plus élevé).
 * Utilisé pour les comparaisons de palier minimum.
 */
export const CAREER_LEVEL_ORDER = [
  CareerLevelKey.BEGINNER,
  CareerLevelKey.CONFIRMED,
  CareerLevelKey.SENIOR,
  CareerLevelKey.PROJECT_MANAGER,
] as const;

export type CareerCriterion = 'missions' | 'hours' | 'ratingAvg' | 'reliability' | 'ratingCount';

export type CareerLevelRule = {
  missionsMin: number;
  heuresMin: number;
  noteMoyenneMin: number;
  fiabiliteMin: number;
  nbEvaluationsMin: number;
};

export const CAREER_RULES = {
  rulesVersion: 1,
  levels: {
    // A beginner has no prerequisite: this is the safe default for a new profile.
    [CareerLevelKey.BEGINNER]: { missionsMin: 0, heuresMin: 0, noteMoyenneMin: 0, fiabiliteMin: 0, nbEvaluationsMin: 0 },
    // Five missions and three evaluations provide a small but meaningful first signal.
    [CareerLevelKey.CONFIRMED]: { missionsMin: 5, heuresMin: 20, noteMoyenneMin: 3.5, fiabiliteMin: 70, nbEvaluationsMin: 3 },
    // The senior threshold combines sustained volume, quality and reliability.
    [CareerLevelKey.SENIOR]: { missionsMin: 20, heuresMin: 100, noteMoyenneMin: 4.2, fiabiliteMin: 85, nbEvaluationsMin: 10 },
    // This threshold is used only for promotion review, never for automatic assignment.
    [CareerLevelKey.PROJECT_MANAGER]: { missionsMin: 40, heuresMin: 200, noteMoyenneMin: 4.5, fiabiliteMin: 90, nbEvaluationsMin: 15 },
  },
} as const satisfies { rulesVersion: number; levels: Record<CareerLevelKey, CareerLevelRule> };

export type CareerRules = typeof CAREER_RULES;
