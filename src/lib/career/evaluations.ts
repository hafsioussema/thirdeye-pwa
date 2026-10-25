import { CareerLevelKey } from './levels';
import { computeLevel } from './compute';
import { computeReliability } from './reliability';

/** What a project manager records about a promoter once an assignment is over. */
export type EvaluationInput = { rating: number; attended: boolean; onTime: boolean; incidents: number; hours: number };

export type EvaluatedStats = { missions: number; hours: number; ratingAvg: number; ratingCount: number; reliability: number };

/**
 * A promoter's career stats from all their evaluations, recomputed from scratch each time so they never drift:
 * a mission (and its hours) counts only when the promoter came; every evaluation counts for the rating and for
 * reliability (attendance, punctuality, incidents and ratings, see reliability.ts).
 */
export function statsFromEvaluations(evaluations: EvaluationInput[]): EvaluatedStats {
  const came = evaluations.filter((e) => e.attended);
  const ratingCount = evaluations.length;
  const ratingAvg = ratingCount ? round(evaluations.reduce((sum, e) => sum + e.rating, 0) / ratingCount, 2) : 0;
  const reliability = ratingCount
    ? computeReliability({
        scheduled: ratingCount,
        attended: came.length,
        onTime: came.filter((e) => e.onTime).length,
        incidents: evaluations.reduce((sum, e) => sum + e.incidents, 0),
        ratingAvg,
        ratingCount,
      }).score
    : 0;
  return {
    missions: came.length,
    hours: round(came.reduce((sum, e) => sum + e.hours, 0), 1),
    ratingAvg,
    ratingCount,
    reliability: Math.round(reliability),
  };
}

/**
 * The level the stats earn (Beginner, Confirmed or Senior). A profile already at Project manager keeps it: that
 * level is only ever given by an explicit HR promotion, never computed (levels.ts).
 */
export function levelAfterEvaluation(stats: EvaluatedStats, current: CareerLevelKey): CareerLevelKey {
  if (current === CareerLevelKey.PROJECT_MANAGER) return current;
  return computeLevel(stats).level;
}

const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;
